import bcrypt from "bcryptjs";

import { findSuperAdminHash } from "@/core/super-admin/access";

/** Hash de uma senha qualquer: e-mail desconhecido gasta o mesmo tempo de bcrypt e não revela quem é operador. */
const DUMMY_HASH = "$2a$10$8IytLfpLpQsVRX/HA3dDX.Nj3YOCqR/q9Ah03t.QC3eP5LLP6Fe7i";

/** Confere a senha DO operador (cada um tem o seu hash em `SUPER_ADMIN_USERS`). Sem configuração ou sem o e-mail: nega. */
export async function verifySuperAdminPassword(email: string, password: string, rawUsers: string | undefined): Promise<boolean> {
  const hash = findSuperAdminHash(email, rawUsers);
  const matches = await bcrypt.compare(password, hash ?? DUMMY_HASH);
  return hash !== null && matches;
}
