import { apiPostMultipart } from '../../lib/api-client';
import { mimeTypeFor, readUploadFile } from '../../lib/file-source';

// Readable ("DEMO-123") or internal ("2-42"). Anything else, such as "../", would change the request path.
const ISSUE_ID = /^[\p{L}\p{N}_]+-\d+$/u;
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

exports.aiTool = {
  name: 'upload_issue_attachment',
  description:
    'Upload a file attachment to an issue. For a file on this computer pass filePath (preferred): the server reads it, so do not read or encode it yourself. Use content (base64) only for small generated content that is not on disk. Upload one file per call.',
  inputSchema: {
    type: 'object',
    properties: {
      issueId: { type: 'string', description: 'Issue ID (e.g. "DEMO-123")' },
      filePath: { type: 'string', description: 'Absolute path of a local file (max 10 MB): png, jpg, jpeg, pdf, txt, md, csv, json, yaml, yml, rs, xls, xlsx, doc, docx, mp4, mov or webm. Must be inside a folder listed in YOUTRACK_UPLOAD_DIRS. Do not combine with content.' },
      fileName: { type: 'string', description: 'Name of the attachment including extension (e.g. "screenshot.png"). Required with content; defaults to the file name with filePath, and must then keep the same file type.' },
      content: { type: 'string', description: 'File content encoded as base64 (max 10 MB before encoding). Do not combine with filePath.' },
      mimeType: { type: 'string', description: 'MIME type (e.g. "image/png"). Required with content; not accepted with filePath.' },
    },
    required: ['issueId'],
  },
  annotations: {
    title: 'Upload issue attachment',
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: false,
    openWorldHint: false,
    returnDirect: false,
  },
  outputSchema: {
    type: 'object',
    properties: {
      id: { type: 'string' },
      name: { type: 'string' },
      url: { type: 'string' },
      mimeType: { type: 'string' },
      size: { type: 'number' },
    },
  },
  execute: (ctx: any) => {
    try {
      if (!ctx.issueId) throw new Error('issueId is required');
      if (!ISSUE_ID.test(ctx.issueId)) throw new Error(`invalid issueId "${ctx.issueId}": expected e.g. "DEMO-123"`);
      if (ctx.filePath && ctx.content) throw new Error('pass either filePath or content, not both');

      let { fileName, mimeType, content } = ctx;
      if (ctx.filePath) {
        if (mimeType) throw new Error('mimeType is not accepted with filePath: it comes from the file extension');
        const file = readUploadFile(ctx.filePath, ctx.settings?.uploadDirs);
        if (fileName && mimeTypeFor(fileName) !== file.mimeType) {
          throw new Error(`fileName "${fileName}" must keep the file type of ${ctx.filePath}`);
        }
        fileName = fileName || file.fileName;
        mimeType = file.mimeType;
        content = file.content;
      }

      if (!fileName) throw new Error('fileName is required');
      if (!content) throw new Error('content is required (or pass filePath instead)');
      if (!mimeType) throw new Error('mimeType is required');

      // ~10 MB file ≈ ~13.3 MB in base64
      const MAX_BASE64_LENGTH = 14 * 1024 * 1024;
      if (content.length > MAX_BASE64_LENGTH) {
        throw new Error('File too large: content exceeds the 10 MB limit');
      }

      // Decoding silently skips bad characters, which would upload a damaged file.
      content = content.replace(/\s/g, '');
      if (content.length % 4 !== 0 || !BASE64.test(content)) {
        throw new Error('content is not valid base64');
      }

      // YouTrack's REST API requires multipart/form-data for attachments;
      // posting JSON with base64Content yields a 0-byte placeholder.
      const result = apiPostMultipart(
        ctx,
        `/issues/${ctx.issueId}/attachments`,
        fileName,
        mimeType,
        content,
        { fields: 'id,name,url,mimeType,size' }
      );
      const first = Array.isArray(result) ? result[0] : result;
      // An empty body or a redirect counts as success over HTTP but stores nothing.
      if (!first?.id) throw new Error('YouTrack did not confirm the upload: no attachment id in the response');

      return {
        id: first?.id,
        name: first?.name,
        url: first?.url,
        mimeType: first?.mimeType,
        size: first?.size,
      };
    } catch (e: any) {
      throw new Error(`ext_upload_issue_attachment failed: ${e.message}`);
    }
  },
};
