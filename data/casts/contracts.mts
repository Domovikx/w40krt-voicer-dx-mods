/**
 * Все контракты голосов в одном месте: `Voice` -> `CastContract`.
 *
 * `Record<Voice, CastContract>` гарантирует, что новый контракт без записи
 * здесь — ошибка компиляции, а лишний ключ — тоже.
 */

import type { CastContract } from "./cast.types.mts";
import type { Voice } from "./voices.mts";
import { Abelard_Werserian } from "./voices/Abelard_Werserian/Abelard_Werserian.mts";
import { Cassia_Orsellio } from "./voices/Cassia_Orsellio/Cassia_Orsellio.mts";
import { Edelthrad } from "./voices/Edelthrad/Edelthrad.mts";
import { Eogann } from "./voices/Eogann/Eogann.mts";
import { Generic_Female_NPC } from "./voices/Generic_Female_NPC/Generic_Female_NPC.mts";
import { Generic_Male_NPC } from "./voices/Generic_Male_NPC/Generic_Male_NPC.mts";
import { Heinrix_van_Calox } from "./voices/Heinrix_van_Calox/Heinrix_van_Calox.mts";
import { Idira_Tlass } from "./voices/Idira_Tlass/Idira_Tlass.mts";
import { Jae_Heydari } from "./voices/Jae_Heydari/Jae_Heydari.mts";
import { Kibellah } from "./voices/Kibellah/Kibellah.mts";
import { Kunrad_Voigtvir } from "./voices/Kunrad_Voigtvir/Kunrad_Voigtvir.mts";
import { Manipulus } from "./voices/Manipulus/Manipulus.mts";
import { Marazhai_Aezyrraesh } from "./voices/Marazhai_Aezyrraesh/Marazhai_Aezyrraesh.mts";
import { Narrator } from "./voices/Narrator/Narrator.mts";
import { Narrator_F } from "./voices/Narrator_F/Narrator_F.mts";
import { Pasqal_Haneumann } from "./voices/Pasqal_Haneumann/Pasqal_Haneumann.mts";
import { Psyker_NPC } from "./voices/Psyker_NPC/Psyker_NPC.mts";
import { Seneschal_NPC } from "./voices/Seneschal_NPC/Seneschal_NPC.mts";
import { Sister_Argenta } from "./voices/Sister_Argenta/Sister_Argenta.mts";
import { Solomon_Antar } from "./voices/Solomon_Antar/Solomon_Antar.mts";
import { Theodora_von_Valancius } from "./voices/Theodora_von_Valancius/Theodora_von_Valancius.mts";
import { Trazyn } from "./voices/Trazyn/Trazyn.mts";
import { Ulfar } from "./voices/Ulfar/Ulfar.mts";
import { Yrliet_Lanaeviss } from "./voices/Yrliet_Lanaeviss/Yrliet_Lanaeviss.mts";

export const CONTRACTS: Readonly<Record<Voice, CastContract>> = {
  Abelard_Werserian,
  Cassia_Orsellio,
  Edelthrad,
  Eogann,
  Generic_Female_NPC,
  Generic_Male_NPC,
  Heinrix_van_Calox,
  Idira_Tlass,
  Jae_Heydari,
  Kibellah,
  Kunrad_Voigtvir,
  Manipulus,
  Marazhai_Aezyrraesh,
  Narrator,
  Narrator_F,
  Pasqal_Haneumann,
  Psyker_NPC,
  Seneschal_NPC,
  Sister_Argenta,
  Solomon_Antar,
  Theodora_von_Valancius,
  Trazyn,
  Ulfar,
  Yrliet_Lanaeviss,
};
