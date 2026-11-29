-- O administrador da plataforma entra com nome de usuário, não com e-mail.
ALTER TABLE "PlatformAdmin" RENAME COLUMN "email" TO "username";
ALTER INDEX "PlatformAdmin_email_key" RENAME TO "PlatformAdmin_username_key";
