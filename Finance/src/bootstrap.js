import { requireHubMembership } from "./hub-access.js";
import { BootScreen } from "./app/boot/boot-screen.js";
import { runStartupChecks } from "./app/boot/startup-checks.js";
import { initializeFinanceD1Sync } from "./cloud/finance-d1-sync.js";

const bootRoot = document.getElementById("boot-layer");
const boot = new BootScreen(bootRoot);
boot.start();

function waitForAvailabilityRecovery() {
  return new Promise(resolve => {
    const finish = () => {
      window.removeEventListener("southstabr:availability-restored", finish);
      resolve();
    };
    window.addEventListener("southstabr:availability-restored", finish, { once: true });
    if (!window.SouthstabrAvailabilityGate?.isActive?.()) finish();
  });
}

try {
  boot.setPhase("access");
  let membership = await requireHubMembership();
  while (membership === false && window.SouthstabrAvailabilityGate?.isActive?.()) {
    await waitForAvailabilityRecovery();
    membership = await requireHubMembership();
  }

  if (membership === false) {
    boot.markCheck("hub", "failed");
    boot.fail(new Error("Finance did not receive a confirmed membership decision. No cloud data was opened."));
  } else {
    boot.markCheck("hub", "passed");

    boot.setPhase("cloud");
    await initializeFinanceD1Sync();
    boot.markCheck("cloud", "passed");

    boot.setPhase("application");
    await import("./app.js");
    boot.markCheck("application", "passed");

    boot.setPhase("workspace");
    await runStartupChecks(boot);
    boot.setPhase("ready");
    await boot.complete();
  }
} catch (error) {
  if (window.SouthstabrAvailabilityGate?.isActive?.()) {
    await waitForAvailabilityRecovery();
    window.location.reload();
  } else {
    boot.fail(error);
  }
  console.error("Finance could not complete startup.", error);
}
