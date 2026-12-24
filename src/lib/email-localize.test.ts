// @ts-nocheck -- Bun's test module is resolved by Bun, not the frontend TypeScript config.
import { expect, test } from "bun:test";
import { emailLanguage, localizeEmail } from "../../supabase/functions/_shared/emailLocalize";

test("Italian welcome confirmation uses Italian subject, body and brand", () => {
  const source = "Criando Músicas <noreply@example.com> | Bem-vindo ao Criando Músicas! | <p>Sua conta foi criada com sucesso. Agora você pode criar músicas personalizadas e emocionar quem você ama.</p> | https://criandomusicas.com.br/criar-musica";
  const localized = localizeEmail(source, "it-IT");
  expect(emailLanguage("it-IT")).toBe("it");
  expect(localized).toContain("Creando Musica");
  expect(localized).toContain("Benvenuto su Creando Musica!");
  expect(localized).toContain("Il tuo account è stato creato con successo.");
  expect(localized).toContain("creandomusica.it");
  expect(localized).not.toContain("Bem-vindo");
  expect(localized).not.toContain("Sua conta");
});
