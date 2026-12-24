# Contributing

Bug reports, fixes, features and documentation are all welcome. For anything bigger than a small fix, open an issue first so we can agree on the approach before you write the code.

## Sign the Contributor License Agreement

Before we can merge your contribution, you must accept our Contributor License Agreement with Aaron Delasy, who owns Huglead. You keep the right to use your contribution however you like. We get the right to license it to others, including under commercial licenses, and we promise to always keep a version of any software that includes it available under a free and open source license.

- **Contributing as an individual?** Read the [Individual Contributor License Agreement](./ICLA.md), then comment on your pull request: `I have read and accept the Huglead ICLA version 1.0. Signed: <your full name>`
- **Contributing for a company or other legal entity?** Someone authorized to sign for it reads the [Entity Contributor License Agreement](./CCLA.md), then comments on the pull request: `I am authorized to sign for <legal entity>, and I have read and accept the Huglead CCLA version 1.0 on its behalf. Signed: <your full name>` The comment also lists the GitHub usernames of everyone who will contribute for it and names a point of contact.

You accept it once. It covers your present and future contributions to Huglead.

## Make a change

1. Fork the repository and create a branch from `main`.
2. Set up the project with the README's [first-time setup](./README.md#first-time-setup).
3. Make the change. The rules for each area of the code are in `.claude/guidance/*-rule.md`.
4. Check it with `./dx.sh bun run type-check`, `./dx.sh bun run lint` and `./dx.sh bun run test`.
5. Open a pull request against `main` that says what changed and why.

Huglead, including the contributions we accept, is released under the [AGPL-3.0 license](./LICENSE).
