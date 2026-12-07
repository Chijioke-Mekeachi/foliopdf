import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PDFDocument } from 'pdf-lib';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PRODUCTION = process.env.NODE_ENV === 'production';

function hasPdfSignature(buffer: Buffer): boolean {
  if (buffer.length < 5) return false;
  // Allow optional UTF-8 BOM or leading whitespace before %PDF-
  const head = buffer.subarray(0, 1024).toString('latin1');
  return head.includes('%PDF-');
}

function sanitizeFileName(name: string): string {
  const cleaned = name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120);
  return cleaned || 'document.pdf';
}

async function createServer() {
  const app = express();
  app.disable('x-powered-by');

  app.use(express.json({ limit: '50mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'foliopdf-processing', timestamp: Date.now() });
  });

  // Server-side PDF inspection endpoint for validating structure, page dimensions, and metadata
  app.post(
    '/api/pdf/inspect',
    express.raw({ type: 'application/pdf', limit: '50mb' }),
    async (req, res) => {
      try {
        const body = req.body;
        if (!Buffer.isBuffer(body) || !hasPdfSignature(body)) {
          res.status(400).json({ error: 'Invalid PDF payload.' });
          return;
        }

        const pdfDoc = await PDFDocument.load(body, { ignoreEncryption: true });
        const pages = pdfDoc.getPages().map((page, index) => {
          const { width, height } = page.getSize();
          return {
            index,
            width: Math.round(width * 100) / 100,
            height: Math.round(height * 100) / 100,
            rotation: page.getRotation().angle,
          };
        });

        res.json({
          pageCount: pdfDoc.getPageCount(),
          title: pdfDoc.getTitle() ?? '',
          author: pdfDoc.getAuthor() ?? '',
          subject: pdfDoc.getSubject() ?? '',
          creator: pdfDoc.getCreator() ?? '',
          isEncrypted: pdfDoc.isEncrypted,
          pages,
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unable to inspect PDF';
        res.status(422).json({ error: message });
      }
    }
  );

  // Server-side PDF merge endpoint (accepts base64-encoded PDF payloads)
  app.post('/api/pdf/merge', async (req, res) => {
    try {
      const files = req.body?.files;
      if (!Array.isArray(files) || files.length < 2 || files.length > 20) {
        res.status(400).json({ error: 'Provide between 2 and 20 PDF files to merge.' });
        return;
      }

      const mergedPdf = await PDFDocument.create();
      for (const item of files) {
        if (!item || typeof item.base64 !== 'string') {
          res.status(400).json({ error: 'Each file entry must include base64 PDF data.' });
          return;
        }
        const buf = Buffer.from(item.base64, 'base64');
        if (!hasPdfSignature(buf)) {
          res.status(400).json({ error: 'One of the provided files is not a valid PDF.' });
          return;
        }
        const srcDoc = await PDFDocument.load(buf, { ignoreEncryption: true });
        const copied = await mergedPdf.copyPages(srcDoc, srcDoc.getPageIndices());
        for (const page of copied) {
          mergedPdf.addPage(page);
        }
      }

      const outBytes = await mergedPdf.save();
      const fileName = sanitizeFileName(
        typeof req.body?.outputName === 'string' ? req.body.outputName : 'merged-document.pdf'
      );
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
      res.send(Buffer.from(outBytes));
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to merge PDFs';
      res.status(500).json({ error: message });
    }
  });

  if (!IS_PRODUCTION) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`FolioPDF Studio server listening on http://0.0.0.0:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
