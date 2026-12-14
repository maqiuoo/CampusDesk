import "dotenv/config";
import { jobs } from "../src/server/services/jobs";
async function run() {
  try {
    await jobs();
  } catch (e) {
    console.error(
      "Scheduled jobs failed",
      e instanceof Error ? e.name : "unknown",
    );
  }
  setTimeout(run, 60000);
}
void run();
