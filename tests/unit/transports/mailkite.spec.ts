/*
 * @adonisjs/mail
 *
 * (c) AdonisJS
 *
 * For the full copyright and license information, please view the LICENSE
 * file that was distributed with this source code.
 */

import { join } from 'node:path'
import { test } from '@japa/runner'

import { captureServer } from '../../helpers.js'
import { Message } from '../../../src/message.js'
import { MailKiteTransport } from '../../../src/transports/mailkite.js'

const SUCCESS_RESPONSE = {
  id: 'msg_mailkite_123',
  status: 'sent',
}

function makeMessage() {
  const message = new Message()
  message.from('sender@example.com', 'Sender')
  message.to('receiver@example.com', 'Receiver')
  message.subject('Hello')
  message.html('<p>Hello</p>')
  return message
}

test.group('MailKite transport | config', () => {
  test('throw when key is missing', () => {
    new MailKiteTransport({ baseUrl: 'https://api.mailkite.dev' } as any)
  }).throws('Invalid config for "mailkite" transport. The "key" property is missing')

  test('throw when baseUrl is missing', () => {
    new MailKiteTransport({ key: 'token' } as any)
  }).throws('Invalid config for "mailkite" transport. The "baseUrl" property is missing')
})

test.group('MailKite transport | payload', () => {
  test('post to the send endpoint with a bearer token', async ({ assert }) => {
    const { server, ready, payload, request } = captureServer(SUCCESS_RESPONSE)
    const baseUrl = await ready

    const response = await new MailKiteTransport({ key: 'mk_live_token', baseUrl }).send(
      makeMessage().toJSON().message
    )
    server.close()

    await payload
    const { url, headers } = await request
    assert.equal(url, '/v1/send')
    assert.equal(headers.authorization, 'Bearer mk_live_token')
    assert.equal(response.messageId, 'msg_mailkite_123')
  })

  test('format named recipients and map cc, bcc and reply-to', async ({ assert }) => {
    const { server, ready, payload } = captureServer(SUCCESS_RESPONSE)
    const baseUrl = await ready

    const message = makeMessage()
    message.to('second@example.com')
    message.cc('cc@example.com', 'Copy')
    message.bcc('bcc@example.com')
    message.replyTo('reply@example.com', 'Reply')

    await new MailKiteTransport({ key: 'token', baseUrl }).send(message.toJSON().message)
    server.close()

    const body = await payload
    assert.equal(body.from, 'Sender <sender@example.com>')
    assert.deepEqual(body.to, ['Receiver <receiver@example.com>', 'second@example.com'])
    assert.deepEqual(body.cc, ['Copy <cc@example.com>'])
    assert.deepEqual(body.bcc, ['bcc@example.com'])
    assert.equal(body.replyTo, 'Reply <reply@example.com>')
    assert.equal(body.subject, 'Hello')
    assert.equal(body.html, '<p>Hello</p>')
  })

  test('send plain text emails and omit optional fields', async ({ assert }) => {
    const { server, ready, payload } = captureServer(SUCCESS_RESPONSE)
    const baseUrl = await ready

    const message = new Message()
    message.from('sender@example.com')
    message.to('receiver@example.com')
    message.subject('Plain')
    message.text('Hello in plain text')

    await new MailKiteTransport({ key: 'token', baseUrl }).send(message.toJSON().message)
    server.close()

    const body = await payload
    assert.equal(body.text, 'Hello in plain text')
    assert.isUndefined(body.html)
    assert.isUndefined(body.cc)
    assert.isUndefined(body.bcc)
    assert.isUndefined(body.replyTo)
  })

  test('forward custom and list headers', async ({ assert }) => {
    const { server, ready, payload } = captureServer(SUCCESS_RESPONSE)
    const baseUrl = await ready

    const message = makeMessage()
    message.header('X-Custom-Header', 'custom-value')
    message.listUnsubscribe('https://example.com/unsubscribe', { oneClick: true })

    await new MailKiteTransport({ key: 'token', baseUrl }).send(message.toJSON().message)
    server.close()

    const body = await payload
    assert.equal(body.headers['X-Custom-Header'], 'custom-value')
    assert.equal(body.headers['List-Unsubscribe'], '<https://example.com/unsubscribe>')
    assert.equal(body.headers['List-Unsubscribe-Post'], 'List-Unsubscribe=One-Click')
  })

  test('resolve attachments to base64 with content type', async ({ assert, fs }) => {
    await fs.create('invoice.txt', 'hello-attachment-bytes')
    const base64 = Buffer.from('hello-attachment-bytes').toString('base64')
    const { server, ready, payload } = captureServer(SUCCESS_RESPONSE)
    const baseUrl = await ready

    const message = makeMessage()
    message.attach(join(fs.basePath, 'invoice.txt'), { contentType: 'text/plain' })

    await new MailKiteTransport({ key: 'token', baseUrl }).send(message.toJSON().message)
    server.close()

    const body = await payload
    assert.deepEqual(body.attachments, [
      { filename: 'invoice.txt', content: base64, contentType: 'text/plain' },
    ])
  })

  test('map embedded attachments as regular attachments', async ({ assert, fs }) => {
    await fs.create('logo.txt', 'hello-embedded-bytes')
    const base64 = Buffer.from('hello-embedded-bytes').toString('base64')
    const { server, ready, payload } = captureServer(SUCCESS_RESPONSE)
    const baseUrl = await ready

    const message = makeMessage()
    message.html('<p>Hello</p> <img src="cid:logo" />')
    message.embed(join(fs.basePath, 'logo.txt'), 'logo')

    await new MailKiteTransport({ key: 'token', baseUrl }).send(message.toJSON().message)
    server.close()

    const body = await payload
    assert.deepEqual(body.attachments, [{ filename: 'logo.txt', content: base64 }])
  })

  test('send MailKite runtime options', async ({ assert }) => {
    const { server, ready, payload } = captureServer(SUCCESS_RESPONSE)
    const baseUrl = await ready

    await new MailKiteTransport({ key: 'token', baseUrl }).send(makeMessage().toJSON().message, {
      templateId: 'tpl_123',
      templateData: { name: 'Gabe' },
      metadata: { user_id: 'usr_1', count: 2 },
      attribution: false,
      trackOpens: true,
      trackClicks: false,
    })
    server.close()

    const body = await payload
    assert.equal(body.templateId, 'tpl_123')
    assert.deepEqual(body.templateData, { name: 'Gabe' })
    assert.deepEqual(body.metadata, { user_id: 'usr_1', count: 2 })
    assert.isFalse(body.attribution)
    assert.isTrue(body.trackOpens)
    assert.isFalse(body.trackClicks)
  })
})
