/**
 * "Oturumu dosyaya aktar": reads the mouse reports of the session's blocks from the store and
 * hands the file to `save`. Kept apart from the screen so it can be tested without a browser.
 */
import type { BlockRecord, BlockStore } from '../storage/blocks';
import { buildSessionExport, sessionExportFileName, type SessionBlockData } from '../storage/sessionExport';
import type { SessionRecord } from '../storage/sessions';
import type { ExportOutcome } from './exportBlock';

const errorText = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/** @param blocks the session's stored blocks in the order they were played */
export async function exportRawSession(
  session: SessionRecord,
  blocks: readonly BlockRecord[],
  store: Pick<BlockStore, 'events'>,
  exportedAt: string,
  save: (fileName: string, text: string) => void,
): Promise<ExportOutcome> {
  try {
    const ids = blocks.map((block) => block.id);
    if (ids.length !== session.blockIds.length || ids.some((id, i) => id !== session.blockIds[i])) {
      return { ok: false, note: `Oturum kaydındaki blok sayısı (${session.blockIds.length}) depodaki bloklarla (${ids.length}) uyuşmuyor; dosya yazılmadı.` };
    }
    const data: SessionBlockData[] = [];
    let reports = 0;
    for (const record of blocks) {
      const events = await store.events(record.id);
      const order = (record.sessionOrder ?? 0) + 1;
      if (!events) return { ok: false, note: `${order}. bloğun mouse olayları depoda bulunamadı; dosya yazılmadı.` };
      if (events.t.length !== record.eventCount) {
        return { ok: false, note: `${order}. blokta depodaki mouse olayı sayısı (${events.t.length}) blok kaydındakiyle (${record.eventCount}) uyuşmuyor; dosya yazılmadı.` };
      }
      data.push({ record, events });
      reports += events.t.length;
    }
    const fileName = sessionExportFileName(session);
    save(fileName, buildSessionExport(session, data, exportedAt));
    return { ok: true, note: `${fileName} tarayıcının indirilenler klasörüne yazıldı (${blocks.length} blok, ${reports} mouse olayı).` };
  } catch (error) {
    return { ok: false, note: `Oturum dosyaya aktarılamadı: ${errorText(error)}` };
  }
}
