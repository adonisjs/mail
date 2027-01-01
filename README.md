# @adonisjs/mail

<br />

[![gh-workflow-image]][gh-workflow-url] [![npm-image]][npm-url] ![][typescript-image] [![license-image]][license-url]

## Introduction
The AdonisJS Mail package is built on top of Nodemailer with support for **queueing emails**, **better testing experience using fakes**, and an **extensive suite of officially maintained transports**.

## Built-in transports
The package exposes the following transports through the `transports` helper. HTTP transports accept a `key`, the provider API `baseUrl` and provider specific runtime options.

| Transport | Helper | API base URL |
| --- | --- | --- |
| SMTP | `transports.smtp` | — |
| Amazon SES | `transports.ses` | — |
| Mailgun | `transports.mailgun` | `https://api.mailgun.net/v3` |
| SparkPost | `transports.sparkpost` | `https://api.sparkpost.com/api/v1` |
| Resend | `transports.resend` | `https://api.resend.com` |
| Brevo | `transports.brevo` | `https://api.brevo.com/v3` |
| Postmark | `transports.postmark` | `https://api.postmarkapp.com` |
| MailKite | `transports.mailkite` | `https://api.mailkite.dev` |

```ts
import { defineConfig, transports } from '@adonisjs/mail'

export default defineConfig({
  default: 'mailkite',
  mailers: {
    mailkite: transports.mailkite({
      key: env.get('MAILKITE_API_KEY'),
      baseUrl: 'https://api.mailkite.dev',
    }),
  },
})
```

## Official Documentation
The documentation is available on the [AdonisJS website](https://docs.adonisjs.com/guides/mail)

## Contributing
One of the primary goals of AdonisJS is to have a vibrant community of users and contributors who believes in the principles of the framework.

We encourage you to read the [contribution guide](https://github.com/adonisjs/.github/blob/main/docs/CONTRIBUTING.md) before contributing to the framework.

## Code of Conduct
In order to ensure that the AdonisJS community is welcoming to all, please review and abide by the [Code of Conduct](https://github.com/adonisjs/.github/blob/main/docs/CODE_OF_CONDUCT.md).

## License
AdonisJS Mail is open-sourced software licensed under the [MIT license](LICENSE.md).

[gh-workflow-image]: https://img.shields.io/github/actions/workflow/status/adonisjs/mail/checks.yml?style=for-the-badge
[gh-workflow-url]: https://github.com/adonisjs/mail/actions/workflows/checks.yml "Github action"

[npm-image]: https://img.shields.io/npm/v/@adonisjs/mail/latest.svg?style=for-the-badge&logo=npm
[npm-url]: https://www.npmjs.com/package/@adonisjs/mail/v/latest "npm"

[typescript-image]: https://img.shields.io/badge/Typescript-294E80.svg?style=for-the-badge&logo=typescript

[license-url]: LICENSE.md
[license-image]: https://img.shields.io/github/license/adonisjs/mail?style=for-the-badge
