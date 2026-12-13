/*
 * @adonisjs/mail
 *
 * (c) AdonisJS
 *
 * For the full copyright and license information, please view the LICENSE
 * file that was distributed with this source code.
 */

import { test } from '@japa/runner'

import { captureServer } from '../../helpers.js'
import { Message } from '../../../src/message.js'
import { SequenzyTransport } from '../../../src/transports/sequenzy.js'

test.group('Sequenzy transport', () => {
  test('send HTML email with recipients, headers, and runtime options', async ({ assert }) => {
    const { server, ready, payload } = captureServer({
      success: true,
      emailSendId: 'send_123',
      status: 'queued',
    })
    const baseUrl = await ready

    const message = new Message()
    message.from('sender@example.com', 'Support')
    message.to('receiver@example.com', 'Jane')
    message.cc('team@example.com')
    message.bcc('archive@example.com')
    message.replyTo('replies@example.com')
    message.subject('Hello')
    message.html('<p>Hello</p>')
    message.header('X-Custom-Header', 'custom-value')

    const transport = new SequenzyTransport({ key: 'seq_test_key', baseUrl })
    const response = await transport.send(message.toJSON().message, {
      trackAs: 'welcome',
      trackingSettings: { openTracking: false, clickTracking: false },
    })
    server.close()

    assert.equal(response.messageId, 'send_123')
    const body = await payload
    assert.equal(body.from, 'Support <sender@example.com>')
    assert.deepEqual(body.to, ['Jane <receiver@example.com>'])
    assert.deepEqual(body.cc, ['team@example.com'])
    assert.deepEqual(body.bcc, ['archive@example.com'])
    assert.equal(body.replyTo, 'replies@example.com')
    assert.equal(body.subject, 'Hello')
    assert.equal(body.body, '<p>Hello</p>')
    assert.equal(body.trackAs, 'welcome')
    assert.deepEqual(body.trackingSettings, { openTracking: false, clickTracking: false })
    assert.equal(body.headers['X-Custom-Header'], 'custom-value')
  })

  test('escape plain text fallback when html is omitted', async ({ assert }) => {
    const { server, ready, payload } = captureServer({
      success: true,
      emailSendId: 'send_text',
    })
    const baseUrl = await ready

    const message = new Message()
    message.from('sender@example.com')
    message.to('receiver@example.com')
    message.subject('Plain')
    message.text('Hello <world> & "team"')

    const transport = new SequenzyTransport({ key: 'seq_test_key', baseUrl })
    const response = await transport.send(message.toJSON().message)
    server.close()

    assert.equal(response.messageId, 'send_text')
    const body = await payload
    assert.equal(body.body, '<pre>Hello &lt;world&gt; &amp; &quot;team&quot;</pre>')
  })

  test('encode regular and inline attachments', async ({ assert }) => {
    const { server, ready, payload } = captureServer({
      success: true,
      emailSendId: 'send_att',
    })
    const baseUrl = await ready

    const message = new Message()
    message.from('sender@example.com')
    message.to('receiver@example.com')
    message.subject('Attachments')
    message.html('<img src="cid:logo" />')
    message.attachData(Buffer.from('hello'), { filename: 'hello.txt', contentType: 'text/plain' })
    message.embedData(Buffer.from([0, 255]), 'logo', {
      filename: 'logo.png',
      contentType: 'image/png',
    })

    const transport = new SequenzyTransport({ key: 'seq_test_key', baseUrl })
    await transport.send(message.toJSON().message)
    server.close()

    const body = await payload
    assert.deepEqual(body.attachments, [
      {
        filename: 'hello.txt',
        content: 'aGVsbG8=',
        contentType: 'text/plain',
      },
      {
        filename: 'logo.png',
        content: 'AP8=',
        contentType: 'image/png',
        contentId: 'logo',
      },
    ])
  })

  test('throw transport error when 2xx response lacks explicit success', async ({ assert }) => {
    const { server, ready } = captureServer({ ok: true })
    const baseUrl = await ready

    const message = new Message()
    message.from('sender@example.com')
    message.to('receiver@example.com')
    message.subject('Hello')
    message.html('<p>Hello</p>')

    const transport = new SequenzyTransport({ key: 'seq_test_key', baseUrl })
    await assert.rejects(
      () => transport.send(message.toJSON().message),
      'Unable to send email using the sequenzy transport'
    )
    server.close()
  })
})
