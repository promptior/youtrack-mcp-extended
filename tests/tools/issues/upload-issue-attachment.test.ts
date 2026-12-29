import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

jest.mock('@jetbrains/youtrack-scripting-api/http');

const mockHttp = require('@jetbrains/youtrack-scripting-api/http');
const uploadIssueAttachment = require('../../../src/tools/issues/upload-issue-attachment');

const defaultSettings = {
  youtrackBaseUrl: 'https://test.youtrack.cloud',
  apiToken: 'test-token',
};

describe('upload_issue_attachment', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('should upload via multipart and return attachment data', () => {
    const mockAttachment = {
      id: 'attach-1',
      name: 'screenshot.png',
      url: 'https://test.youtrack.cloud/api/files/attach-1',
      mimeType: 'image/png',
      size: 102400,
    };

    const mockConnection = {
      addHeader: jest.fn(),
      postMultipart: jest.fn().mockReturnValue({
        isSuccess: true,
        code: 200,
        response: JSON.stringify(mockAttachment),
      }),
    };

    mockHttp.Connection.mockReturnValue(mockConnection);

    const result = uploadIssueAttachment.aiTool.execute({
      issueId: 'DEMO-1',
      fileName: 'screenshot.png',
      content: 'aGVsbG8gd29ybGQ=',
      mimeType: 'image/png',
      settings: defaultSettings,
    });

    expect(result).toEqual({
      id: 'attach-1',
      name: 'screenshot.png',
      url: 'https://test.youtrack.cloud/api/files/attach-1',
      mimeType: 'image/png',
      size: 102400,
    });
    expect(mockConnection.addHeader).toHaveBeenCalledWith('Authorization', 'Bearer test-token');
    expect(mockConnection.postMultipart).toHaveBeenCalled();
  });

  it('should call postMultipart against /issues/{id}/attachments with the right args', () => {
    const mockConnection = {
      addHeader: jest.fn(),
      postMultipart: jest.fn().mockReturnValue({
        isSuccess: true,
        code: 200,
        response: JSON.stringify({ id: 'a-1', name: 'file.txt', url: '', mimeType: 'text/plain', size: 100 }),
      }),
    };

    mockHttp.Connection.mockReturnValue(mockConnection);

    uploadIssueAttachment.aiTool.execute({
      issueId: 'DEMO-7',
      fileName: 'file.txt',
      content: 'dGVzdA==',
      mimeType: 'text/plain',
      settings: defaultSettings,
    });

    const [url, fileName, mimeType, base64] = mockConnection.postMultipart.mock.calls[0];
    expect(url).toContain('/issues/DEMO-7/attachments');
    expect(url).toContain('fields=');
    expect(fileName).toBe('file.txt');
    expect(mimeType).toBe('text/plain');
    expect(base64).toBe('dGVzdA==');
  });

  it('should accept response that is an array of attachments and pick first', () => {
    const mockConnection = {
      addHeader: jest.fn(),
      postMultipart: jest.fn().mockReturnValue({
        isSuccess: true,
        code: 200,
        response: JSON.stringify([{ id: 'a-2', name: 'doc.pdf', url: '', mimeType: 'application/pdf', size: 200 }]),
      }),
    };

    mockHttp.Connection.mockReturnValue(mockConnection);

    const result = uploadIssueAttachment.aiTool.execute({
      issueId: 'DEMO-1',
      fileName: 'doc.pdf',
      content: 'cGRmY29udGVudA==',
      mimeType: 'application/pdf',
      settings: defaultSettings,
    });

    expect(result.id).toBe('a-2');
    expect(result.mimeType).toBe('application/pdf');
  });

  it('should throw when issueId is missing', () => {
    expect(() =>
      uploadIssueAttachment.aiTool.execute({
        fileName: 'file.txt',
        content: 'dGVzdA==',
        mimeType: 'text/plain',
        settings: defaultSettings,
      })
    ).toThrow('ext_upload_issue_attachment failed: issueId is required');
  });

  it('should throw when fileName is missing', () => {
    expect(() =>
      uploadIssueAttachment.aiTool.execute({
        issueId: 'DEMO-1',
        content: 'dGVzdA==',
        mimeType: 'text/plain',
        settings: defaultSettings,
      })
    ).toThrow('ext_upload_issue_attachment failed: fileName is required');
  });

  it('should throw when content is missing', () => {
    expect(() =>
      uploadIssueAttachment.aiTool.execute({
        issueId: 'DEMO-1',
        fileName: 'file.txt',
        mimeType: 'text/plain',
        settings: defaultSettings,
      })
    ).toThrow('ext_upload_issue_attachment failed: content is required');
  });

  it('should throw when mimeType is missing', () => {
    expect(() =>
      uploadIssueAttachment.aiTool.execute({
        issueId: 'DEMO-1',
        fileName: 'file.txt',
        content: 'dGVzdA==',
        settings: defaultSettings,
      })
    ).toThrow('ext_upload_issue_attachment failed: mimeType is required');
  });

  it('should reject mimeType containing parameters that would break curl -F syntax', () => {
    const mockConnection = {
      addHeader: jest.fn(),
      postMultipart: jest.fn(),
    };
    mockHttp.Connection.mockReturnValue(mockConnection);

    expect(() =>
      uploadIssueAttachment.aiTool.execute({
        issueId: 'DEMO-1',
        fileName: 'safe.png',
        content: 'dGVzdA==',
        mimeType: 'image/png;filename=evil.exe',
        settings: defaultSettings,
      })
    ).toThrow(/Invalid mimeType/);
    expect(mockConnection.postMultipart).not.toHaveBeenCalled();
  });

  it('should throw on API error', () => {
    const mockConnection = {
      addHeader: jest.fn(),
      postMultipart: jest.fn().mockReturnValue({
        isSuccess: false,
        code: 400,
        response: 'Bad request',
      }),
    };

    mockHttp.Connection.mockReturnValue(mockConnection);

    expect(() =>
      uploadIssueAttachment.aiTool.execute({
        issueId: 'DEMO-1',
        fileName: 'bad.bin',
        content: 'aW52YWxpZA==',
        mimeType: 'application/octet-stream',
        settings: defaultSettings,
      })
    ).toThrow('ext_upload_issue_attachment failed: YouTrack API error 400:');
  });

  describe('filePath', () => {
    let root: string;
    let allowed: string;
    let postMultipart: jest.Mock;

    beforeEach(() => {
      root = fs.mkdtempSync(path.join(os.tmpdir(), 'yt-test-'));
      allowed = path.join(root, 'allowed');
      fs.mkdirSync(allowed);
      postMultipart = jest.fn().mockReturnValue({
        isSuccess: true,
        code: 200,
        response: JSON.stringify([{ id: 'a-3' }]),
      });
      mockHttp.Connection.mockReturnValue({ addHeader: jest.fn(), postMultipart });
    });

    afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

    const write = (file: string, data: string | Buffer = 'hello') => {
      fs.writeFileSync(file, data);
      return file;
    };

    const run = (args: object, uploadDirs: string[] = [allowed]) =>
      uploadIssueAttachment.aiTool.execute({
        issueId: 'DEMO-1',
        ...args,
        settings: { ...defaultSettings, uploadDirs },
      });

    it('reads the file and infers name and MIME type', () => {
      const file = write(path.join(allowed, 'captura, sesión.PNG'));

      expect(run({ filePath: file }).id).toBe('a-3');
      expect(postMultipart.mock.calls[0].slice(1)).toEqual([
        'captura, sesión.PNG',
        'image/png',
        Buffer.from('hello').toString('base64'),
      ]);
    });

    it('lets fileName rename the attachment', () => {
      const file = write(path.join(allowed, 'data.txt'));

      run({ filePath: file, fileName: 'evidence.txt' });

      expect(postMultipart.mock.calls[0].slice(1, 3)).toEqual(['evidence.txt', 'text/plain']);
    });

    it('allows a rename between extensions of the same type', () => {
      run({ filePath: write(path.join(allowed, 'photo.jpg')), fileName: 'photo.jpeg' });

      expect(postMultipart.mock.calls[0].slice(1, 3)).toEqual(['photo.jpeg', 'image/jpeg']);
    });

    it.each(['png', 'jpg', 'jpeg', 'pdf', 'txt', 'md', 'csv', 'json', 'yaml', 'yml', 'rs', 'xls', 'xlsx', 'doc', 'docx', 'mp4', 'mov', 'webm'])(
      'accepts .%s files',
      extension => {
        run({ filePath: write(path.join(allowed, `file.${extension}`)) });

        expect(postMultipart).toHaveBeenCalled();
      }
    );

    it.each([
      ['no folders are configured', () => ({ args: { filePath: write(path.join(allowed, 'a.txt')) }, dirs: [] }), /filePath is disabled/],
      ['the path is relative', () => ({ args: { filePath: 'a.txt' } }), /absolute path/],
      ['the file does not exist', () => ({ args: { filePath: path.join(allowed, 'nope.txt') } }), /File not found/],
      ['the file is outside', () => ({ args: { filePath: write(path.join(root, 'secret.txt')) } }), /outside the allowed/],
      ['the path escapes with ..', () => {
        write(path.join(root, 'secret.txt'));
        return { args: { filePath: `${allowed}${path.sep}..${path.sep}secret.txt` } };
      }, /outside the allowed/],
      ['a link points outside', () => {
        const outside = path.join(root, 'private');
        fs.mkdirSync(outside);
        write(path.join(outside, 'secret.txt'));
        // A junction needs no special privileges on Windows; ignored elsewhere.
        fs.symlinkSync(outside, path.join(allowed, 'link'), 'junction');
        return { args: { filePath: path.join(allowed, 'link', 'secret.txt') } };
      }, /outside the allowed/],
      ['the path is a folder', () => {
        fs.mkdirSync(path.join(allowed, 'sub'));
        return { args: { filePath: path.join(allowed, 'sub') } };
      }, /Not a file/],
      ['the file is empty', () => ({ args: { filePath: write(path.join(allowed, 'e.txt'), '') } }), /File is empty/],
      ['the file exceeds 10 MB', () => ({ args: { filePath: write(path.join(allowed, 'big.mp4'), Buffer.alloc(10 * 1024 * 1024 + 1)) } }), /too large/],
      ['the type is not allowed', () => ({ args: { filePath: write(path.join(allowed, 'server.rdp')) } }), /File type not allowed/],
      ['there is no extension', () => ({ args: { filePath: write(path.join(allowed, 'id_rsa')) } }), /File type not allowed/],
      ['the new name changes the type', () => ({ args: { filePath: write(path.join(allowed, 'a.txt')), fileName: 'x.html' } }), /must keep the file type/],
      ['mimeType is passed', () => ({ args: { filePath: write(path.join(allowed, 'a.txt')), mimeType: 'text/html' } }), /mimeType is not accepted/],
      ['the configured folder is relative', () => ({ args: { filePath: write(path.join(allowed, 'a.txt')) }, dirs: ['.'] }), /is not an absolute path/],
      ['the configured folder does not exist', () => ({ args: { filePath: write(path.join(allowed, 'a.txt')) }, dirs: [path.join(root, 'nope')] }), /does not exist/],
      ['filePath and content are both passed', () => ({ args: { filePath: write(path.join(allowed, 'a.txt')), content: 'dGVzdA==' } }), /not both/],
    ])('refuses when %s', (_case, setup: () => { args: object; dirs?: string[] }, error) => {
      const { args, dirs } = setup();

      expect(() => run(args, dirs)).toThrow(error);
      expect(postMultipart).not.toHaveBeenCalled();
    });
  });

  it.each(['../articles/A-1', '..', 'DEMO-1/../x', 'DEMO-1?fields=x', 'DEMO'])('should reject issueId %s', issueId => {
    expect(() =>
      uploadIssueAttachment.aiTool.execute({
        issueId,
        fileName: 'a.txt',
        content: 'dGVzdA==',
        mimeType: 'text/plain',
        settings: defaultSettings,
      })
    ).toThrow(/invalid issueId/);
    expect(mockHttp.Connection).not.toHaveBeenCalled();
  });

  it.each(['!!!!', 'dGVzdA', 'dGVz!A==', 'dGVzdA==extra'])('should reject malformed base64 %s', content => {
    expect(() =>
      uploadIssueAttachment.aiTool.execute({
        issueId: '2-42',
        fileName: 'a.txt',
        content,
        mimeType: 'text/plain',
        settings: defaultSettings,
      })
    ).toThrow(/not valid base64/);
    expect(mockHttp.Connection).not.toHaveBeenCalled();
  });

  it.each(['', '[]', '{}'])('should fail when the response is "%s"', response => {
    mockHttp.Connection.mockReturnValue({
      addHeader: jest.fn(),
      postMultipart: jest.fn().mockReturnValue({ isSuccess: true, code: 302, response }),
    });

    expect(() =>
      uploadIssueAttachment.aiTool.execute({
        issueId: 'DEMO-1',
        fileName: 'a.txt',
        content: 'dGVzdA==',
        mimeType: 'text/plain',
        settings: defaultSettings,
      })
    ).toThrow(/did not confirm the upload/);
  });

  it('should have correct annotations', () => {
    expect(uploadIssueAttachment.aiTool.annotations.readOnlyHint).toBe(false);
    expect(uploadIssueAttachment.aiTool.annotations.destructiveHint).toBe(false);
    expect(uploadIssueAttachment.aiTool.annotations.idempotentHint).toBe(false);
  });

  it('should have outputSchema defined', () => {
    expect(uploadIssueAttachment.aiTool.outputSchema).toBeDefined();
    expect(uploadIssueAttachment.aiTool.outputSchema.properties.id).toBeDefined();
    expect(uploadIssueAttachment.aiTool.outputSchema.properties.name).toBeDefined();
    expect(uploadIssueAttachment.aiTool.outputSchema.properties.url).toBeDefined();
  });
});

export {};
