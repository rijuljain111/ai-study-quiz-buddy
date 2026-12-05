import JSZip from "jszip";

const TEXT_EXTENSIONS = new Set([
  "txt",
  "md",
  "markdown",
  "csv",
  "json",
  "ts",
  "tsx",
  "js",
  "jsx",
  "py",
  "html",
  "css",
  "java",
  "c",
  "cpp",
  "xml",
  "yaml",
  "yml",
]);

function getExtension(filename: string): string {
  const parts = filename.toLowerCase().split(".");
  return parts.length > 1 ? parts[parts.length - 1] : "";
}

async function extractPptxText(file: File): Promise<string> {
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const slidePaths = Object.keys(zip.files)
    .filter((name) => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
    .sort((a, b) => {
      const numA = parseInt(a.match(/slide(\d+)\.xml/i)?.[1] ?? "0", 10);
      const numB = parseInt(b.match(/slide(\d+)\.xml/i)?.[1] ?? "0", 10);
      return numA - numB;
    });

  if (slidePaths.length === 0) {
    throw new Error(`No slides found inside "${file.name}".`);
  }

  const parser = new DOMParser();
  const slidesText: string[] = [];

  for (let i = 0; i < slidePaths.length; i++) {
    const xmlStr = await zip.files[slidePaths[i]].async("string");
    const doc = parser.parseFromString(xmlStr, "application/xml");
    const textNodes = Array.from(doc.getElementsByTagName("a:t"));
    const content = textNodes
      .map((node) => node.textContent?.trim() ?? "")
      .filter(Boolean)
      .join(" ");

    if (content) {
      slidesText.push(`[Slide ${i + 1}] ${content}`);
    }
  }

  return slidesText.join("\n\n");
}

async function extractDocxText(file: File): Promise<string> {
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const docFile = zip.files["word/document.xml"];
  if (!docFile) {
    throw new Error(`Could not read document content from "${file.name}".`);
  }

  const xmlStr = await docFile.async("string");
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlStr, "application/xml");
  const textNodes = Array.from(doc.getElementsByTagName("w:t"));
  return textNodes
    .map((node) => node.textContent ?? "")
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

async function extractPdfText(file: File): Promise<string> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = `https://unpkg.com/pdfjs-dist@${pdfjs.version}/build/pdf.worker.min.mjs`;

  const arrayBuffer = await file.arrayBuffer();
  const pdf = await pdfjs.getDocument({ data: arrayBuffer }).promise;
  const pages: string[] = [];

  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
    const page = await pdf.getPage(pageNum);
    const textContent = await page.getTextContent();
    const pageText = textContent.items
      .map((item) => ("str" in item ? item.str : ""))
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();

    if (pageText) {
      pages.push(`[Page ${pageNum}] ${pageText}`);
    }
  }

  return pages.join("\n\n");
}

export interface ExtractionResult {
  combinedText: string;
  processedFiles: string[];
  skippedFiles: string[];
}

/**
 * Extracts readable study text from uploaded files or folders
 * (supports .pdf, .pptx, .docx, .txt, .md, .csv, .json, and code files).
 */
export async function extractTextFromFiles(
  fileList: FileList | File[]
): Promise<ExtractionResult> {
  const files = Array.from(fileList);
  const chunks: string[] = [];
  const processedFiles: string[] = [];
  const skippedFiles: string[] = [];

  for (const file of files) {
    const ext = getExtension(file.name);
    const displayName = file.webkitRelativePath || file.name;

    try {
      let text = "";
      if (ext === "pdf") {
        text = await extractPdfText(file);
      } else if (ext === "pptx") {
        text = await extractPptxText(file);
      } else if (ext === "docx") {
        text = await extractDocxText(file);
      } else if (TEXT_EXTENSIONS.has(ext) || file.type.startsWith("text/")) {
        text = (await file.text()).trim();
      } else {
        skippedFiles.push(displayName);
        continue;
      }

      if (text) {
        chunks.push(`--- ${displayName} ---\n${text}`);
        processedFiles.push(displayName);
      } else {
        skippedFiles.push(displayName);
      }
    } catch {
      skippedFiles.push(displayName);
    }
  }

  return {
    combinedText: chunks.join("\n\n"),
    processedFiles,
    skippedFiles,
  };
}
