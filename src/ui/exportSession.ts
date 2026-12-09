/**
 * "Oturumu dosyaya aktar": reads the mouse reports of the session's blocks from the store and
 * hands the file to `save`. Kept apart from the screen so it can be tested without a browser.
 */
import type { BlockRecord, BlockStore } from '../storage/blocks';
import { buildSessionExport, buildSessionsExport, sessionExportFileName, sessionsExportFileName, type ExportedSession, type SessionBlockData } from '../storage/sessionExport';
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

/**
 * "Tüm oturumları dosyaya aktar": every given session with its blocks and their mouse reports
 * in one file. Nothing is written when one of them is not whole in the store.
 * @param blocksOf the stored blocks of a session in the order they were played
 * @param save     takes the file as pieces of text to be joined
 */
export async function exportAllSessions(
  sessions: readonly SessionRecord[],
  blocksOf: (session: SessionRecord) => readonly BlockRecord[],
  store: Pick<BlockStore, 'events'>,
  exportedAt: string,
  save: (fileName: string, parts: string[]) => void,
): Promise<ExportOutcome> {
  try {
    if (sessions.length === 0) return { ok: false, note: 'Aktarılacak oturum yok.' };
    const whole: ExportedSession[] = [];
    let blockCount = 0;
    let reports = 0;
    for (const session of sessions) {
      const blocks = blocksOf(session);
      const ids = blocks.map((block) => block.id);
      const when = new Date(session.startedAt).toLocaleString('tr-TR');
      if (ids.length !== session.blockIds.length || ids.some((id, i) => id !== session.blockIds[i])) {
        return { ok: false, note: `${when} oturumunun kaydındaki blok sayısı (${session.blockIds.length}) depodaki bloklarla (${ids.length}) uyuşmuyor; dosya yazılmadı.` };
      }
      const data: SessionBlockData[] = [];
      for (const record of blocks) {
        const events = await store.events(record.id);
        if (!events || events.t.length !== record.eventCount) {
          return { ok: false, note: `${when} oturumunun ${(record.sessionOrder ?? 0) + 1}. bloğunun mouse olayları depoda eksik; dosya yazılmadı.` };
        }
        data.push({ record, events });
        reports += events.t.length;
      }
      blockCount += blocks.length;
      whole.push({ session, blocks: data });
    }
    const fileName = sessionsExportFileName(exportedAt, whole.length);
    save(fileName, buildSessionsExport(whole, exportedAt));
    return { ok: true, note: `${fileName} tarayıcının indirilenler klasörüne yazıldı (${whole.length} oturum, ${blockCount} blok, ${reports} mouse olayı).` };
  } catch (error) {
    return { ok: false, note: `Oturumlar dosyaya aktarılamadı: ${errorText(error)}` };
  }
}
