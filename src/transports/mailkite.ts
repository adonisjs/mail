/*
 * @adonisjs/mail
 *
 * (c) AdonisJS
 *
 * For the full copyright and license information, please view the LICENSE
 * file that was distributed with this source code.
 */

import ky from 'ky'
import { createTransport, type Transport } from 'nodemailer'
import type MailMessage from 'nodemailer/lib/mailer/mail-message.js'

import debug from '../debug.js'
import { MailResponse } from '../mail_response.js'
import { E_MAIL_TRANSPORT_ERROR } from '../errors.js'
import { BaseApiTransport } from './base_api_transport.js'
import { normalizeBaseUrl, extractMessageHeaders, resolveAttachmentContent } from '../utils.js'

import type {
  MailKiteConfig,
  NodeMailerMessage,
  MailKiteRuntimeConfig,
  MailKiteSentMessageInfo,
} from '../types.js'

/**
 * Shape of the response returned by the MailKite send API
 */
type MailKiteApiResponse = {
  id: string
  status: string
}

/**
 * Transport for nodemailer
 */
class NodeMailerTransport implements Transport {
  name = 'mailkite'
  version = '1.0.0'

  #config: MailKiteConfig

  constructor(config: MailKiteConfig) {
    this.#config = config
  }

  /**
   * Format a single recipient as an RFC 5322 address string. MailKite
   * accepts display names in the same "Name <address>" form.
   */
  #formatAddress(recipient: string | { name?: string; address?: string }) {
    if (typeof recipient === 'string') {
      return recipient
    }

    if (recipient.name) {
      return `${recipient.name} <${recipient.address}>`
    }

    return recipient.address!
  }

  /**
   * Formatting recipients for the MailKite API
   */
  #formatRecipients(
    recipients?: MailMessage['data']['to'] | MailMessage['data']['cc'] | MailMessage['data']['bcc']
  ): string[] {
    if (!recipients) {
      return []
    }

    if (Array.isArray(recipients)) {
      return (recipients as any[]).map((recipient) => this.#formatAddress(recipient))
    }

    return [this.#formatAddress(recipients as any)]
  }

  /**
   * Prepare the payload by converting the Mail message to the format
   * accepted by the MailKite `/v1/send` API.
   */
  async #preparePayload(mail: MailMessage) {
    const payload: Record<string, any> = {
      from: this.#formatRecipients(mail.data.from)[0],
      to: this.#formatRecipients(mail.data.to),
      subject: mail.data.subject,
    }

    if (mail.data.cc) {
      payload.cc = this.#formatRecipients(mail.data.cc)
    }

    if (mail.data.bcc) {
      payload.bcc = this.#formatRecipients(mail.data.bcc)
    }

    /**
     * MailKite takes a single reply-to address, so use the first
     * one when nodemailer is given a list.
     */
    if (mail.data.replyTo) {
      payload.replyTo = this.#formatRecipients(mail.data.replyTo)[0]
    }

    if (mail.data.html) {
      payload.html = mail.data.html
    }

    if (mail.data.text) {
      payload.text = mail.data.text
    }

    if (mail.data.attachments) {
      payload.attachments = await Promise.all(
        mail.data.attachments.map(async (attachment, index) => {
          const content = await resolveAttachmentContent(mail, index)
          const item: Record<string, any> = {
            filename: attachment.filename || 'attachment',
            content: content.toString('base64'),
          }

          if (attachment.contentType) {
            item.contentType = attachment.contentType
          }

          /**
           * MailKite does not support inline `cid` attachments, so embedded
           * attachments are sent as regular attachments.
           */
          return item
        })
      )
    }

    const headers = extractMessageHeaders(mail)
    if (headers) {
      payload.headers = headers
    }

    if (this.#config.templateId !== undefined) {
      payload.templateId = this.#config.templateId
    }

    if (this.#config.templateData !== undefined) {
      payload.templateData = this.#config.templateData
    }

    if (this.#config.metadata !== undefined) {
      payload.metadata = this.#config.metadata
    }

    if (this.#config.attribution !== undefined) {
      payload.attribution = this.#config.attribution
    }

    if (this.#config.trackOpens !== undefined) {
      payload.trackOpens = this.#config.trackOpens
    }

    if (this.#config.trackClicks !== undefined) {
      payload.trackClicks = this.#config.trackClicks
    }

    return payload
  }

  /**
   * Returns the URL for the MailKite send endpoint
   */
  #getSendUrl() {
    return `${normalizeBaseUrl(this.#config.baseUrl)}/v1/send`
  }

  /**
   * Send the message
   */
  async send(
    mail: MailMessage,
    callback: (err: Error | null, info: MailKiteSentMessageInfo) => void
  ) {
    try {
      const url = this.#getSendUrl()
      const envelope = mail.message.getEnvelope()
      const payload = await this.#preparePayload(mail)

      debug('mailkite mail url "%s"', url)
      debug('mailkite mail payload %O', payload)

      const response = await ky.post<MailKiteApiResponse>(url, {
        json: payload,
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json',
          'Authorization': `Bearer ${this.#config.key}`,
        },
      })

      const body = await response.json()
      const messageId = body.id ? body.id.replace(/^<|>$/g, '') : mail.message.messageId()

      callback(null, { messageId, envelope, id: body.id, status: body.status })
    } catch (error) {
      callback(
        new E_MAIL_TRANSPORT_ERROR('Unable to send email using the mailkite transport', {
          cause: error,
        }),
        undefined as any
      )
    }
  }
}

/**
 * Transport for sending emails using the MailKite `/v1/send` REST API.
 */
export class MailKiteTransport extends BaseApiTransport<MailKiteConfig> {
  constructor(config: MailKiteConfig) {
    super('mailkite', config)
  }

  /**
   * Send message
   */
  async send(
    message: NodeMailerMessage,
    config?: MailKiteRuntimeConfig
  ): Promise<MailResponse<MailKiteSentMessageInfo>> {
    const mailkiteTransport = new NodeMailerTransport({ ...this.config, ...config })
    const transporter = createTransport(mailkiteTransport)

    const mailkiteResponse = await transporter.sendMail(message)
    return new MailResponse(
      mailkiteResponse.messageId,
      mailkiteResponse.envelope,
      mailkiteResponse as unknown as MailKiteSentMessageInfo
    )
  }
}
