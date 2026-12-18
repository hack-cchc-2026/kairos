"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { client } from "@/lib/auth-client";
import { Button } from "@/components/ui/button";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Alert, AlertDescription } from "@/components/ui/alert";
export default function Login() {
  const router = useRouter();
  const [join, toggle] = useState(false);
  const [error, setError] = useState("");
  const action = join ? "Crear cuenta" : "Iniciar sesión";
  async function submit(data: FormData) {
    const email = String(data.get("email")),
      password = String(data.get("password"));
    const result = join
      ? await client.signUp.email({
          name: String(data.get("name")),
          email,
          password,
        })
      : await client.signIn.email({ email, password });
    if (result.error)
      return setError(
        result.error.status === 429
          ? "Demasiados intentos. Esperá unos segundos y volvé a intentar."
          : "Revisá tus datos y volvé a intentar.",
      );
    router.replace("/chat");
  }
  return (
    <main className="grid min-h-dvh place-items-center px-6">
      <form action={submit} className="w-full max-w-sm">
        <FieldGroup>
          <h1 className="text-xl font-semibold">{action}</h1>
          {join && (
            <Field>
              <FieldLabel htmlFor="name">Nombre</FieldLabel>
              <Input id="name" autoComplete="name" required name="name" />
            </Field>
          )}
          <Field>
            <FieldLabel htmlFor="email">Correo electrónico</FieldLabel>
            <Input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              required
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="password">Contraseña</FieldLabel>
            <Input
              id="password"
              name="password"
              type="password"
              autoComplete={join ? "new-password" : "current-password"}
              required
              minLength={8}
            />
          </Field>
          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
          <Button type="submit">{action}</Button>
          <Button
            type="button"
            variant="link"
            onClick={() => {
              toggle(!join);
              setError("");
            }}
          >
            {join ? "Ya tengo cuenta" : "Crear cuenta"}
          </Button>
        </FieldGroup>
      </form>
    </main>
  );
}
