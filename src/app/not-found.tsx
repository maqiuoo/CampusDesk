import { Logo } from "@/shared/ui";
export default function Missing() {
  return (
    <main className="auth">
      <div>
        <Logo />
        <h1>404</h1>
        <a className="link" href="/app">
          CampusDesk →
        </a>
      </div>
    </main>
  );
}
