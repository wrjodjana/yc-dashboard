import { hashPassword } from "./chat.ts";

const password = process.argv[2];
if (!password || password.length < 12) {
  process.stderr.write('Give a password of 12 or more characters: npm run chat:hash -- "<password>"\n');
  process.exit(1);
}
process.stdout.write(`${hashPassword(password)}\n`);
