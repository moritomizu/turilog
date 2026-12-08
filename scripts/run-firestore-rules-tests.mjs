import { existsSync } from "node:fs";
import { spawnSync } from "node:child_process";

const projectId = "demo-tsurilogue-privacy";
if (!projectId.startsWith("demo-")) throw new Error("Refusing to run against a non-demo Firebase project.");

const bundledJavaHome = "/tmp/tsurilogue-jdk21/Contents/Home";
const javaHome = process.env.JAVA_HOME || (existsSync(`${bundledJavaHome}/bin/java`) ? bundledJavaHome : "");
if (!javaHome || !existsSync(`${javaHome}/bin/java`)) {
  throw new Error("Java 21 is required. Set JAVA_HOME to a local JDK; Production credentials are not needed.");
}

const firebaseBin = process.platform === "win32" ? "node_modules/.bin/firebase.cmd" : "node_modules/.bin/firebase";
const command = [
  "emulators:exec",
  "--only",
  "firestore",
  "--project",
  projectId,
  "node --test --test-concurrency=1 tests/firestore-public-privacy.test.mjs"
];
const result = spawnSync(firebaseBin, command, {
  stdio: "inherit",
  env: {
    ...process.env,
    JAVA_HOME: javaHome,
    GCLOUD_PROJECT: projectId,
    FIREBASE_CONFIG: JSON.stringify({ projectId })
  }
});
process.exit(result.status ?? 1);
