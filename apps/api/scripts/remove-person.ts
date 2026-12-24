import { disconnectDatabase, remoteDatabaseId } from "@huglead/db/node";
import * as readline from "node:readline";
import { findStoredPerson, removableProfileUrl } from "../src/engine/person-lookup.js";
import { type PersonRecords, removePerson } from "../src/engine/person.js";

const EXAMPLE_LINK = "https://www.linkedin.com/in/robin-example";
const YES = ["y", "yes"];

async function ask(question: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });

    rl.once("close", () => {
      reject(new Error("\nStopped. Nothing was changed."));
    });
    rl.question(question, (answer) => {
      resolve(answer.trim());
      rl.close();
    });
  });
}

async function agrees(question: string): Promise<boolean> {
  return YES.includes((await ask(`${question} [y/N] `)).toLowerCase());
}

async function confirmUnusualLink(profileUrl: string): Promise<boolean> {
  console.log(`  ${profileUrl}`);
  return agrees(
    "  This link has unusual characters and nothing is stored under it. " +
      "Is it exactly the link they sent?",
  );
}

async function askProfileUrl(): Promise<string> {
  while (true) {
    const profileUrl = await removableProfileUrl(await ask("Profile link: "), confirmUnusualLink);

    if (profileUrl !== null) {
      return profileUrl;
    }

    console.error(
      "  A link to a person's LinkedIn, X or Reddit profile is needed. " +
        `Paste the full link, for example ${EXAMPLE_LINK}`,
    );
  }
}

function printRecords({ leads, people, signals }: PersonRecords): void {
  console.log(`  leads:          ${String(leads)}`);
  console.log(`  signals:        ${String(signals)}`);
  console.log(`  person records: ${String(people)}`);
}

function isEmpty({ leads, people, signals }: PersonRecords): boolean {
  return leads + people + signals === 0;
}

function printLinkedProfiles(profiles: readonly string[]): void {
  if (profiles.length === 0) {
    return;
  }

  console.log("Also stored under these links of the same person, which are removed with it:");

  for (const profile of profiles) {
    console.log(`  ${profile}`);
  }
}

function printSameName(profiles: readonly string[], wasNameKnown: boolean): void {
  if (!wasNameKnown) {
    console.log("\nNo name is typed or stored, so other links of this person were not looked for.");
    return;
  }

  if (profiles.length === 0) {
    console.log("\nNo other link is stored under the same name.");
    return;
  }

  console.log("\nThe same name is also stored under these links:");

  for (const profile of profiles) {
    console.log(`  ${profile}`);
  }

  console.log(
    "They may be the same person or someone else, and this run does not delete them.\n" +
      "Run the script again for each one that is the same person.",
  );
}

async function run(): Promise<void> {
  console.log("Remove a person: delete what is stored about them and never store them again.\n");
  console.log(
    `Database: ${remoteDatabaseId === null ? "local (this checkout)" : `production (${remoteDatabaseId})`}\n`,
  );

  const profileUrl = await askProfileUrl();
  const name = await ask("Name (leave empty if you don't know it): ");
  const { isRemoved, linkedProfiles, names, records, sameNameProfiles } = await findStoredPerson(
    profileUrl,
    name,
  );

  console.log(`\nLink:         ${profileUrl}`);
  console.log(`Stored names: ${names.join(", ") || "none"}`);
  console.log(`Removed list: ${isRemoved ? "already on it" : "not on it"}`);
  printLinkedProfiles(linkedProfiles);
  console.log("Stored about this person:");
  printRecords(records);
  printSameName(sameNameProfiles, name !== "" || names.length > 0);

  const question = isRemoved
    ? "Delete whatever is left?"
    : "Delete this and put every link of this person on the removed list?";

  if (!(await agrees(`\n${question}`))) {
    console.log("Nothing was changed.");
    return;
  }

  const deleted = await removePerson(profileUrl).catch((err: unknown) => {
    throw new Error("The removal did not finish. Run the script again for the same link.", {
      cause: err,
    });
  });

  if (isRemoved) {
    console.log("\nThis person was already removed.");
  }

  if (isEmpty(deleted)) {
    console.log(isRemoved ? "Nothing was left to delete." : "\nNothing was stored about them.");
  } else {
    console.log("\nDeleted:");
    printRecords(deleted);
  }

  console.log("These links are on the removed list, so nothing is stored under them again:");

  for (const link of [profileUrl, ...linkedProfiles]) {
    console.log(`  ${link}`);
  }
}

function printError(err: unknown): void {
  if (err instanceof Error && err.cause !== undefined) {
    printError(err.cause);
  }

  console.error(err instanceof Error ? err.message : err);
}

async function main(): Promise<void> {
  if (process.argv.length > 2) {
    throw new Error(
      "Don't pass anything on the command line: arguments stay in your shell history. " +
        `Start the script without them and paste the link when asked, for example ${EXAMPLE_LINK}`,
    );
  }

  await run();
}

main()
  .catch((err: unknown) => {
    printError(err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await disconnectDatabase();
    process.exit(process.exitCode ?? 0);
  });
