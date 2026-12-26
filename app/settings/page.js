import { cookies } from "next/headers";
import SettingsForm from "../../components/SettingsForm";
import { listStaff, readSessionToken } from "../../lib/access";
import { getSettings, listCompanyFiles } from "../../lib/accounts";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const [settings, files, staff, jar] = await Promise.all([getSettings(), listCompanyFiles(), listStaff(), cookies()]);
  const people = staff.map(({ code, ...row }) => row);
  const isAdmin = readSessionToken(jar.get("almsar_gate")?.value || "")?.role === "admin";
  return <SettingsForm settings={settings} files={files} staff={people} isAdmin={isAdmin} />;
}
