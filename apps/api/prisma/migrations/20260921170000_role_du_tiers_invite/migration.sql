-- Les informations sur le tiers vivent sur l'invitation, pas sur une fiche à
-- part : elles n'ont de sens qu'au moment où l'on partage un agenda.
DROP TABLE IF EXISTS "relatives";

ALTER TABLE "child_calendar_shares" ADD COLUMN "invitedRole" "RelativeRole";
ALTER TABLE "child_calendar_shares" ADD COLUMN "invitedPhone" TEXT;
