import fs from 'fs';
import path from 'path';
import simpleGit from 'simple-git';

const rewriteMarkdown = (file: string) => {
  const content = fs.readFileSync(file, 'utf-8').replace(/]\(.*images\//g, '](/images/');
  fs.writeFileSync(file, content, 'utf-8');
};

/**
 * Copy `srcDir` into `tarDir`, optionally transforming each markdown file's text.
 *
 * @param transform receives the file's content and its path relative to `srcDir`
 *   (posix separators), so a link can be resolved against the file's own directory.
 */
const copyFolder = (
  srcDir: string,
  tarDir: string,
  transform?: (content: string, relPath: string) => string,
  relBase = '',
) => {
  const files = fs.readdirSync(srcDir);
  if (fs.existsSync(tarDir) === false) {
    fs.mkdirSync(tarDir, { recursive: true });
  }

  files.forEach((file) => {
    const srcPath = path.join(srcDir, file);
    const tarPath = path.join(tarDir, file);
    const relPath = relBase ? `${relBase}/${file}` : file;

    const stats = fs.statSync(srcPath);
    if (stats.isDirectory()) {
      copyFolder(srcPath, tarPath, transform, relPath);
    } else {
      fs.copyFileSync(srcPath, tarPath);
      if (tarPath.endsWith('.md')) {
        rewriteMarkdown(tarPath);
        if (transform) {
          fs.writeFileSync(tarPath, transform(fs.readFileSync(tarPath, 'utf-8'), relPath), 'utf-8');
        }
      }
    }
  });
};

/**
 * Rewrite a link that points outside the docs tree into an absolute GitHub URL.
 *
 * The v2 docs are copied verbatim, so their relative links are resolved against the
 * source file's own directory first: only a link that resolves ABOVE `docs/` refers to
 * a repository file (README, deploy manifests, module sources) and needs an absolute
 * URL — a relative one would 404 on the site. Links that stay inside `docs/` are left
 * alone and keep working under `docs/v2/`.
 */
const REPO_BLOB = 'https://github.com/apache/eventmesh/blob/develop/';
const REPO_TREE = 'https://github.com/apache/eventmesh/tree/develop/';

const rewriteRepoLinks = (content: string, dirOfFile: string): string =>
  content.replace(/\]\((\.{1,2}\/[^)]*)\)/g, (match, link) => {
    const hashAt = link.indexOf('#');
    const pathPart = hashAt >= 0 ? link.slice(0, hashAt) : link;
    const fragment = hashAt >= 0 ? link.slice(hashAt) : '';

    // Walk the link's segments against the file's directory depth rather than trusting
    // normalize() alone: from `quickstart/`, `../README.md` normalizes to `README.md`,
    // which does not start with `..` even though it escaped docs/ by exactly one level.
    const depth = dirOfFile === '.' ? 0 : dirOfFile.split('/').length;
    const segments = pathPart.split('/');
    let level = depth;
    let escaped = false;
    for (const segment of segments) {
      if (segment === '.' || segment === '') {
        continue;
      }
      if (segment === '..') {
        level -= 1;
        if (level < 0) {
          escaped = true;
          break;
        }
      } else {
        level += 1;
      }
    }
    if (!escaped) {
      return match;
    }

    // Everything after the leading `../` runs is the repository-root-relative target.
    const target = segments.filter((s) => s !== '..' && s !== '.' && s !== '').join('/');
    const isFile = /\.(md|yaml|yml|properties|java|json)$/.test(target);
    return `](${isFile ? REPO_BLOB : REPO_TREE}${target}${fragment})`;
  });

const fetch = async () => {
  console.log('[Apache EventMesh Site] Fetch apache/eventmesh');
  if (fs.existsSync('./tmp')) {
    fs.rmSync('./tmp', {
      recursive: true,
    });
  }
  const git = simpleGit();
  await git.clone(
    'https://github.com/apache/eventmesh.git',
    './tmp/eventmesh',
  );

  console.log('[Apache EventMesh Site] Extract documentation from apache/eventmesh');
  // The v2 documentation set lives on `develop` and is mirrored into `docs/v2/` — alongside
  // the v1 pages, not over them. The previous version of this script read `docs/en/` and
  // `docs/zh/` from `master`; neither path exists there any more, so it silently copied
  // nothing.
  await git.cwd('./tmp/eventmesh').checkout('develop', ['-f']);
  copyFolder('./tmp/eventmesh/docs/', './docs/v2/', (content, relPath) =>
    rewriteRepoLinks(content, path.posix.dirname(relPath)));

  console.log('[Apache EventMesh Site] Removed tmp/eventmesh');
  fs.rmSync('./tmp', {
    recursive: true,
  });
};

fetch();
