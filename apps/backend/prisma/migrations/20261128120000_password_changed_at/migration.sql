-- Aditiva: sessões emitidas antes da última troca de senha deixam de valer.
ALTER TABLE "User" ADD COLUMN "passwordChangedAt" TIMESTAMP(3);
ALTER TABLE "StaffMember" ADD COLUMN "passwordChangedAt" TIMESTAMP(3);
