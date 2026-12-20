import { LoginForm } from "./login/login-form";

const card =
  "w-full max-w-sm overflow-y-auto rounded-xl border bg-background/80 p-6 shadow-lg backdrop-blur-md [@media(max-height:700px)]:p-4 [@media(max-height:700px)]:[&_[data-slot=field-group]]:gap-3";

export function HeroSignIn({ signUp }: { signUp: boolean }) {
  return (
    <div className="landing-signin">
      <div className={card}>
        <LoginForm signUp={signUp} heading="h2" />
      </div>
    </div>
  );
}
