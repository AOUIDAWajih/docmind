import AuthGate from "@/components/AuthGate";
import CloudApp from "@/components/CloudApp";

export default function Home() {
  return (
    <AuthGate>
      <CloudApp />
    </AuthGate>
  );
}
