/**
 * "Ham bloğu dosyaya aktar": reads the block's mouse reports from the store and hands the file
 * to `save`. Kept apart from the screen so it can be tested without a browser.
 */
import { blockExportFileName, buildBlockExport } from '../storage/blockExport';
import type { BlockRecord, BlockStore } from '../storage/blocks';

export interface ExportOutcome {
  ok: boolean;
  /** What the screen shows next to the button (Turkish). */
  note: string;
}

const errorText = (error: unknown): string => (error instanceof Error ? error.message : String(error));

export async function exportRawBlock(
  block: BlockRecord,
  blocks: Pick<BlockStore, 'events'>,
  exportedAt: string,
  save: (fileName: string, text: string) => void,
): Promise<ExportOutcome> {
  try {
    const events = await blocks.events(block.id);
    if (!events) return { ok: false, note: 'Bu bloğun mouse olayları depoda bulunamadı; dosya yazılmadı.' };
    if (events.t.length !== block.eventCount) {
      return {
        ok: false,
        note: `Depodaki mouse olayı sayısı (${events.t.length}) blok kaydındakiyle (${block.eventCount}) uyuşmuyor; dosya yazılmadı.`,
      };
    }
    const fileName = blockExportFileName(block);
    save(fileName, buildBlockExport(block, events, exportedAt));
    return { ok: true, note: `${fileName} tarayıcının indirilenler klasörüne yazıldı (${events.t.length} mouse olayı).` };
  } catch (error) {
    return { ok: false, note: `Blok dosyaya aktarılamadı: ${errorText(error)}` };
  }
}
