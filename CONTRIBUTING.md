# Contributing

Thank you for wanting to improve Harness203. It is developed by Claramap LLC and open to contributions.

## Before you start

- **Read [AGENTS.md](AGENTS.md).** It says which rules the design depends on and what good and bad changes look like. It applies to people as much as to AI agents.
- **For anything larger than a small fix, open an issue first** and say what you plan. It saves you from building something that will not be accepted.
- **Be decent to each other.** The [code of conduct](CODE_OF_CONDUCT.md) applies everywhere in this project.
- **Security problems are reported privately.** See [SECURITY.md](SECURITY.md). Do not put them in an issue or a pull request.

## Making a change

1. Fork the repository and make a branch.
2. Set up and build: see [DEVELOPMENT.md](DEVELOPMENT.md).
3. Make the change. Keep it small and about one thing.
4. Add a check for new behaviour: in `test/unit.mjs` if it needs no browser, otherwise in `test/e2e.mjs`.
5. Run `npm run build`, then `npm test`. Both must pass.
6. Update `ARCHITECTURE.md` if behaviour changed, and the README if users will notice.
7. Open a pull request. Say what changed, why, and what you tested and did not test.

## What we look for

- **A new capability goes in its own folder under `tools/`.** See [tools/README.md](tools/README.md).
- **No new dependencies** without a strong reason given in the pull request.
- **Anything that acts asks the user first**, and permissions are decided only in `src/panel/grants.js`.
- **Plain words** in everything a user reads.
- **Honest reporting.** If you did not run something, say so.

## Sign your commits

Every commit must be signed off. This is your statement that you wrote the change, or otherwise have the right to submit it, under the project's licence. It is the [Developer Certificate of Origin](https://developercertificate.org/), version 1.1.

Add the sign-off with the `-s` flag:

```
git commit -s -m "Describe the change"
```

It adds a line like this to the commit message, using the name and email in your git settings:

```
Signed-off-by: Your Name <you@example.com>
```

Use your real name. Pull requests with commits that are not signed off cannot be merged.

## Licence of contributions

Harness203 is under the [Apache License 2.0](LICENSE). By contributing, you agree that your contribution is licensed under the same licence, as its section 5 provides. You keep the copyright in what you wrote.

## Name and logo

The Harness203 name and logo are trademarks of Claramap LLC and are not covered by the licence. Contributing does not give a right to use them. See [TRADEMARKS.md](TRADEMARKS.md).

## Tools and skills of your own

You do not need to contribute a tool or skill here to publish it. You may keep it in your own repository under any licence you choose. If you want it included in Harness203, send a pull request and it will be under the Apache License 2.0 like the rest.
