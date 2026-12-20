import { PublicBrand } from "../public-brand";
import { AppHeader } from "../app-header";

export default function LoginLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="shell">
      <AppHeader start={<PublicBrand />} />
      {children}
    </div>
  );
}
