"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { z } from "zod";
import { client } from "@/lib/auth-client";
import { Button } from "@/components/ui/button";
import {
  Field,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { roleLabels, roles } from "@/shared/agents";
import { Input } from "@/components/ui/input";
import { Alert, AlertDescription } from "@/components/ui/alert";

const touch = "max-[700px]:h-11";

export function LoginForm({
  signUp,
  heading: Heading = "h1",
}: {
  signUp: boolean;
  heading?: "h1" | "h2";
}) {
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
          role: z.enum(roles).parse(data.get("role")),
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
    <form
      action={submit}
      aria-labelledby="sign-in-title"
      className="w-full max-w-sm"
    >
      <FieldGroup>
        <Heading id="sign-in-title" className="text-xl font-semibold">
          {action}
        </Heading>
        {join && (
          <>
            <Field>
              <FieldLabel htmlFor="name">Nombre</FieldLabel>
              <Input
                id="name"
                autoComplete="name"
                required
                name="name"
                className={touch}
              />
            </Field>
            <FieldSet>
              <FieldLegend variant="label">Tipo de cuenta</FieldLegend>
              <RadioGroup name="role" required>
                {roles.map((role) => (
                  <Field key={role} orientation="horizontal">
                    <RadioGroupItem value={role} id={"role-" + role} />
                    <FieldLabel
                      htmlFor={"role-" + role}
                      className={touch + " items-center"}
                    >
                      {roleLabels[role]}
                    </FieldLabel>
                  </Field>
                ))}
              </RadioGroup>
            </FieldSet>
          </>
        )}
        <Field>
          <FieldLabel htmlFor="email">Correo electrónico</FieldLabel>
          <Input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            required
            className={touch}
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
            className={touch}
          />
        </Field>
        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        <Button type="submit" className={touch}>
          {action}
        </Button>
        {signUp && (
          <Button
            type="button"
            variant="link"
            className={touch}
            onClick={() => {
              toggle(!join);
              setError("");
            }}
          >
            {join ? "Ya tengo cuenta" : "Crear cuenta"}
          </Button>
        )}
      </FieldGroup>
    </form>
  );
}
