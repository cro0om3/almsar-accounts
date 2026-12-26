import ReportsView from "../../components/ReportsView";
import { additionalReportData, getSettings, listCustomers, listInvoices, listPayslips, listPurchaseOrders, listVendors } from "../../lib/accounts";

export const dynamic = "force-dynamic";

export default async function ReportsPage() {
  const [invoices, customers, vendors, purchaseOrders, payslips, settings, additional] = await Promise.all([
    listInvoices(true),
    listCustomers(true),
    listVendors(true),
    listPurchaseOrders(true),
    listPayslips(true),
    getSettings(),
    additionalReportData(),
  ]);
  return (
    <ReportsView
      data={{ invoices, customers, vendors, purchaseOrders, payslips, ...additional }}
      settings={{
        companyName: settings.companyName || "",
        companyNameArabic: settings.companyNameArabic || "",
        address: settings.address || "",
        vatNumber: settings.vatNumber || "",
        email: settings.email || "",
        website: settings.website || "",
        footerAddressEnglish: settings.footerAddressEnglish || "",
        footerContactEnglish: settings.footerContactEnglish || "",
        currency: settings.currency || "AED",
      }}
    />
  );
}
