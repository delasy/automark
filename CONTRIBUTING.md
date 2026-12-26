# Contributing

Bug reports, fixes, features and documentation are all welcome. For anything bigger than a small fix, open an issue first so we can agree on the approach before you write the code.

## Sign the Contributor License Agreement

Before we can merge your contribution, you must accept our Contributor License Agreement with Aaron Delasy, who owns Huglead. You keep the right to use your contribution however you like. We get the right to license it to others, including under commercial licenses, and we promise to always keep a version of any software that includes it available under a free and open source license.

- **Contributing as an individual?** Read the [Individual Contributor License Agreement](./ICLA.md), then sign it through the link that the CLA assistant bot posts on your pull request: sign in with GitHub, enter your full name and agree. The bot recognizes you only if your commits use an email address linked to your GitHub account. If the bot is down or stuck, comment on your pull request instead: `I have read and accept the Huglead ICLA version 1.0. Signed: <your full name>`
- **Contributing for a company or other legal entity?** Someone authorized to sign for it reads the [Entity Contributor License Agreement](./CCLA.md), then comments on the pull request: `I am authorized to sign for <legal entity>, and I have read and accept the Huglead CCLA version 1.0 on its behalf. Signed: <your full name>` The comment also lists the GitHub usernames of everyone who will contribute for it and names a point of contact. The bot handles only individuals, so you can ignore its request.

You accept it once. It covers your present and future contributions to Huglead.

## Make a change

1. Fork the repository and create a branch from `main`.
2. Set up the project with the README's [first-time setup](./README.md#first-time-setup).
3. Make the change. The rules for each area of the code are in `.claude/guidance/*-rule.md`.
4. Check it with `./dx.sh bun run type-check`, `./dx.sh bun run lint` and `./dx.sh bun run test`.
5. Open a pull request against `main` that says what changed and why.

## Maintain the agreement

The bot shows contributors [this gist](https://gist.github.com/delasy/51804aca5d9768264db9ce5931cfb1dc), which must stay identical to `ICLA.md`. Any edit to the gist, even a typo fix, makes everyone sign again, so edit it only for a new version of the agreement:

1. Merge the change to `ICLA.md`, with a new version number and date there and the new number in the comment above. Use full URLs for links, since relative ones break in the gist.
2. Update the gist: `gh gist edit 51804aca5d9768264db9ce5931cfb1dc --filename ICLA.md ICLA.md`.
3. Check that this prints nothing: `gh gist view 51804aca5d9768264db9ce5931cfb1dc --raw --filename ICLA.md | diff - ICLA.md`.

The bot's `license/cla` check is optional and blocks nothing, so look for a signature or a comment before you merge someone else's pull request. Check the commit authors too: for a commit whose email isn't linked to a GitHub account, the bot goes by the Git author name, which anyone can set. When a company accepts the entity agreement, add its contributors' usernames to the bot's exempt list.

## License

Huglead, including the contributions we accept, is released under the [AGPL-3.0 license](./LICENSE).
