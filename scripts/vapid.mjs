// Generates a VAPID key pair for Web Push. Copy the output into .env.local.
import { generateVAPIDKeys } from "web-push";

const { publicKey, privateKey } = generateVAPIDKeys();
console.log(`NEXT_PUBLIC_VAPID_PUBLIC_KEY=${publicKey}`);
console.log(`VAPID_PRIVATE_KEY=${privateKey}`);
console.log(`VAPID_SUBJECT=mailto:you@example.com`);
console.error("\nAdd these lines to .env.local, then restart `npm run dev` and `npm run watcher`.");
