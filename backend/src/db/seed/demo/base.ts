import type { Database } from "@/modules/identity/identity.repository"
import { reconcileInstitutionAdmin } from "@/modules/identity/identity.seed.repository"
import { seedDemoPeople } from "./people"
import { seedBaseContracts } from "./contracts"

export async function seedBaseDemo(database: Database, uploadDir: string) {
  await database.transaction(async (transaction) => {
    const tx = transaction as unknown as Database
    const people = await seedDemoPeople(tx)
    await seedBaseContracts(tx, people, uploadDir)
    await reconcileInstitutionAdmin(tx, true)
  })
}
