import { AppShell } from "@/components/layout";
import { AuthGate } from "@/features/auth";

export default function MainLayout({ children }: LayoutProps<"/">) {
  return (
    <AuthGate>
      <AppShell>{children}</AppShell>
    </AuthGate>
  );
}
