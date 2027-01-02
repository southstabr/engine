import { requireHubMembership } from "../hub-access.js";
import { initializeFinanceD1Sync } from "../cloud/finance-d1-sync.js";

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

export async function startFinanceWorkspace() {
  let membership = await requireHubMembership();
  while (membership === false && window.SouthstabrAvailabilityGate?.isActive?.()) {
    await waitForAvailabilityRecovery();
    membership = await requireHubMembership();
  }
  if (membership !== true && membership?.authorized !== true) return false;
  await initializeFinanceD1Sync(membership === true ? null : membership);
  await import("./app.js");
  return true;
}
