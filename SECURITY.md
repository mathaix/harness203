# Security

Harness203 lets an AI model read web pages and act in your browser, so security reports matter to us. Harness203 is developed by Claramap LLC.

## Reporting a problem

**Please do not open a public issue for a security problem.** A public report gives everyone the details before there is a fix.

Report it privately instead:

1. On GitHub, open this repository's **Security** tab and choose **Report a vulnerability**. Only the maintainers can see it.
2. If you cannot use that, write to the contact address given in the [Terms of Service](TERMS.md) and say only that you have a security report. We will reply with a private way to send the details.

Please include:

- what an attacker could do, and who would be affected;
- the steps to see it, with a test page if you have one;
- the version of Harness203 (shown on Chrome's Extensions page) and the model you used.

## What to expect

- We aim to reply within 5 working days.
- We will tell you whether we can reproduce it and what we plan to do.
- We will credit you in the fix unless you ask us not to.
- Please give us reasonable time to fix it before you publish the details.

## What counts

Anything that gets round a protection listed in [Security risks](docs/security.md), for example:

- a page or a tool server making the model click, type, send or save without the question it should have asked;
- page content reaching a website or server the user did not choose;
- a web page reading keys, tokens or anything else the extension stores;
- a script running from HTML the model wrote;
- a skill or tool server keeping its "always allowed" status after it changed.

## What is already known

These are described in [Security risks](docs/security.md) and are not new reports on their own:

- A page can contain text that steers the model. Reports are welcome when the steering leads to an action or a data leak that an approval should have stopped, not when the model merely gives a wrong answer.
- Convenience settings ("Don't ask again" for a site, "Always allow" for a tool server, Auto and Full access) reduce protection by design.
- Saved keys are encrypted, but the encryption key is in the same Chrome profile. Someone who can use or copy the whole profile may be able to read them.

## Supported versions

Only the latest release is supported. Fixes are not applied to older versions.

## Testing

Test only on your own browser, accounts and pages. Do not test against other people's accounts or data.
