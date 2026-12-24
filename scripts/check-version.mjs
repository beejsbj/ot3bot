// Fails unless package.json and app.json carry the same version, and, when a tag is given, the tag
// is that version with a leading v. Prints the version for GitHub Actions.
import { appendFileSync, readFileSync } from "node:fs";

const pkg = JSON.parse(readFileSync("package.json", "utf8")).version;
const app = JSON.parse(readFileSync("app.json", "utf8")).expo.version;
const tag = process.argv[2];
const fail = (message) => {
  console.error(message);
  process.exit(1);
};
if (pkg !== app) fail(`package.json is ${pkg} but app.json is ${app}`);
if (tag && tag.replace(/^refs\/tags\//, "") !== `v${pkg}`) fail(`tag ${tag} doesn't match version v${pkg}`);
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `version=${pkg}\n`);
console.log(`version ${pkg}`);
