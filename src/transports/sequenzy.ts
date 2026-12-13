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
import { normalizeBaseUrl, extractMessageHeaders, resolveAttachmentContent } from '../utils.js'
import { MailResponse } from '../mail_response.js'
import { E_MAIL_TRANSPORT_ERROR } from '../errors.js'
import { BaseApiTransport } from './base_api_transport.js'

import type {
  SequenzyConfig,
  NodeMailerMessage,
  SequenzyRuntimeConfig,
  SequenzySentMessageInfo,
} from '../types.js'

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

/**
 * Transport for nodemailer
 */
class NodeMailerTransport implements Transport {
  name = 'sequenzy'
  version = '1.0.0'

  #config: SequenzyConfig

  constructor(config: SequenzyConfig) {
    this.#config = config
  }

  /**
   * Formatting recipients for Sequenzy API call
   */
  #formatRecipients(
    recipients?:
      | MailMessage['data']['from']
      | MailMessage['data']['to']
      | MailMessage['data']['cc']
      | MailMessage['data']['bcc']
      | MailMessage['data']['replyTo']
  ): string[] {
    if (!recipients) {
      return []
    }

    if (Array.isArray(recipients)) {
      return (recipients as any[]).map((recipient) => {
        if (typeof recipient === 'string') {
          return recipient
        }

        if (recipient.name) {
          return `${recipient.name} <${recipient.address}>`
        }

        return recipient.address
      })
    }

    if (typeof recipients === 'string') {
      return [recipients]
    }

    if (recipients.name) {
      return [`${recipients.name} <${recipients.address}>`]
    }

    return [recipients.address!]
  }

  /**
   * Prepare the payload by converting Mail message to the format
   * accepted by Sequenzy
   */
  async #preparePayload(mail: MailMessage) {
    const html =
      typeof mail.data.html === 'string' && mail.data.html.length > 0
        ? mail.data.html
        : typeof mail.data.text === 'string' && mail.data.text.length > 0
          ? `<pre>${escapeHtml(mail.data.text)}</pre>`
          : undefined

    const payload: Record<string, any> = {
      to: this.#formatRecipients(mail.data.to),
      subject: mail.data.subject,
    }

    const from = this.#formatRecipients(mail.data.from)[0]
    if (from) {
      payload.from = from
    }

    if (html) {
      payload.body = html
    }

    if (mail.data.bcc) {
      payload.bcc = this.#formatRecipients(mail.data.bcc)
    }

    if (mail.data.cc) {
      payload.cc = this.#formatRecipients(mail.data.cc)
    }

    if (mail.data.replyTo) {
      const replyTo = this.#formatRecipients(mail.data.replyTo)[0]
      if (replyTo) {
        payload.replyTo = replyTo
      }
    }

    if (mail.data.attachments) {
      payload.attachments = await Promise.all(
        mail.data.attachments.map(async (attachment, index) => {
          const content = await resolveAttachmentContent(mail, index)
          const item: Record<string, any> = {
            filename: attachment.filename,
            content: content.toString('base64'),
          }

          if (attachment.contentType) {
            item.contentType = attachment.contentType
          }

          if (attachment.cid) {
            item.contentId = attachment.cid
          }

          return item
        })
      )
    }

    if (this.#config.slug) {
      payload.slug = this.#config.slug
    }

    if (this.#config.variables) {
      payload.variables = this.#config.variables
    }

    if (this.#config.preview) {
      payload.preview = this.#config.preview
    }

    if (this.#config.trackAs) {
      payload.trackAs = this.#config.trackAs
    }

    if (this.#config.emailType) {
      payload.emailType = this.#config.emailType
    }

    if (this.#config.subscriberExternalId) {
      payload.subscriberExternalId = this.#config.subscriberExternalId
    }

    if (this.#config.trackingSettings) {
      payload.trackingSettings = this.#config.trackingSettings
    }

    if (typeof this.#config.deliver === 'boolean') {
      payload.deliver = this.#config.deliver
    }

    const headers = extractMessageHeaders(mail)
    if (headers) {
      payload.headers = headers
    }

    return payload
  }

  /**
   * Returns the normalized base URL for the API
   */
  #getBaseUrl() {
    return normalizeBaseUrl(this.#config.baseUrl)
  }

  /**
   * Send the message
   */
  async send(
    mail: MailMessage,
    callback: (err: Error | null, info: SequenzySentMessageInfo) => void
  ) {
    try {
      const url = `${this.#getBaseUrl()}/api/v1/transactional/send`
      const envelope = mail.message.getEnvelope()
      const payload = await this.#preparePayload(mail)
      const requestHeaders: Record<string, string> = {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
        'Authorization': `Bearer ${this.#config.key}`,
      }

      if (this.#config.idempotencyKey) {
        requestHeaders['Idempotency-Key'] = this.#config.idempotencyKey
      }

      debug('sequenzy mail url "%s"', url)
      debug('sequenzy mail payload %O', payload)

      const response = await ky.post<{
        success?: boolean
        emailSendId?: string
        jobId?: string
        status?: string
        error?: string
      }>(url, {
        json: payload,
        headers: requestHeaders,
      })

      const body = await response.json()
      if (body.success !== true || typeof body.emailSendId !== 'string' || !body.emailSendId) {
        throw new Error(body.error ?? 'Sequenzy response did not confirm acceptance')
      }

      const messageId = body.emailSendId.replace(/^<|>$/g, '')
      callback(null, {
        messageId,
        envelope,
        success: true,
        emailSendId: body.emailSendId,
        jobId: body.jobId,
        status: body.status,
      })
    } catch (error) {
      callback(
        new E_MAIL_TRANSPORT_ERROR('Unable to send email using the sequenzy transport', {
          cause: error,
        }),
        undefined as any
      )
    }
  }
}

/**
 * Transport for sending using the Sequenzy `/api/v1/transactional/send` API.
 */
export class SequenzyTransport extends BaseApiTransport<SequenzyConfig> {
  constructor(config: SequenzyConfig) {
    super('sequenzy', config)
  }

  /**
   * Send message
   */
  async send(
    message: NodeMailerMessage,
    config?: SequenzyRuntimeConfig
  ): Promise<MailResponse<SequenzySentMessageInfo>> {
    const sequenzyTransport = new NodeMailerTransport({ ...this.config, ...config })
    const transporter = createTransport(sequenzyTransport)

    const sequenzyResponse = await transporter.sendMail(message)
    return new MailResponse(
      sequenzyResponse.messageId,
      sequenzyResponse.envelope,
      sequenzyResponse as unknown as SequenzySentMessageInfo
    )
  }
}
