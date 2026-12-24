/*
## 核心功能

覆盖 scheduled article selector 相关行为的 Vitest 测试用例。

## 输入

接收被测纯函数与构造的文件/日期数据。

## 输出

输出自动化断言结果，保护日期解析、目录包含与当天文章筛选不回归。

## 定位

位于 tests/，是回归测试层。

## 依赖

关键依赖：Vitest、`../services/scheduled-article-selector.js`。

## 维护规则

- 修改逻辑后同步更新本文件说明书。
*/

import { describe, it, expect } from 'vitest';
import {
  formatLocalDate,
  getTodayLocalDate,
  isPathInFolders,
  getFrontmatterLocalDate,
  selectScheduledArticles,
  articlesFromMetadataCache,
} from '../services/scheduled-article-selector.js';

describe('Scheduled article selector', () => {
  it('formats local dates as YYYY-MM-DD', () => {
    const local = new Date(2026, 11, 24, 23, 59, 59);
    expect(formatLocalDate(local)).toBe('2026-12-24');
    expect(getTodayLocalDate(new Date(2026, 0, 5, 0, 0, 0))).toBe('2026-01-05');
    expect(formatLocalDate(new Date('invalid'))).toBe('');
  });

  it('checks folder containment recursively with Windows-safe normalization', () => {
    expect(isPathInFolders('posts/2026/a.md', ['posts'])).toBe(true);
    expect(isPathInFolders('posts/nested/deep/a.md', ['posts'])).toBe(true);
    expect(isPathInFolders('Posts\\Nested\\a.md', ['posts'])).toBe(true);
    expect(isPathInFolders('posts2/a.md', ['posts'])).toBe(false);
    expect(isPathInFolders('other/posts/a.md', ['posts'])).toBe(false);
    expect(isPathInFolders('posts/a.md', ['/posts/', 'drafts'])).toBe(true);
    expect(isPathInFolders('posts/a.md', [])).toBe(false);
  });

  it('parses plain date, ISO datetime and YAML Date values', () => {
    expect(getFrontmatterLocalDate({ date: '2026-12-24' })).toBe('2026-12-24');
    expect(getFrontmatterLocalDate({ date: '2026-12-24T10:30:00' })).toBe('2026-12-24');
    expect(getFrontmatterLocalDate({ date: new Date(2026, 11, 24, 8, 0) })).toBe('2026-12-24');
    const zoned = '2026-12-24T23:30:00Z';
    expect(getFrontmatterLocalDate({ date: zoned })).toBe(formatLocalDate(new Date(zoned)));
    expect(getFrontmatterLocalDate({ date: '2026-02-30' })).toBe('');
    expect(getFrontmatterLocalDate({ date: 'not-a-date' })).toBe('');
    expect(getFrontmatterLocalDate({ date: 20261224 })).toBe('');
    expect(getFrontmatterLocalDate({})).toBe('');
    expect(getFrontmatterLocalDate(null)).toBe('');
  });

  it('selects only markdown files inside folders whose date matches today', () => {
    const files = [
      { path: 'posts/a.md', frontmatter: { date: '2026-12-24' } },
      { path: 'posts/nested/b.md', frontmatter: { date: '2026-12-24' } },
      { path: 'posts/old.md', frontmatter: { date: '2026-12-23' } },
      { path: 'posts/invalid.md', frontmatter: { date: '2026-13-40' } },
      { path: 'posts/missing.md', frontmatter: {} },
      { path: 'posts/image.png', frontmatter: { date: '2026-12-24' } },
      { path: 'posts/readme.txt', frontmatter: { date: '2026-12-24' } },
      { path: 'other/c.md', frontmatter: { date: '2026-12-24' } },
      { path: 'Posts\\Nested\\c.md', frontmatter: { date: '2026-12-24' } },
    ];
    const selected = selectScheduledArticles({
      files,
      folderPaths: ['posts'],
      today: '2026-12-24',
    });
    expect(selected.map((item) => item.path)).toEqual([
      'posts/a.md',
      'posts/nested/b.md',
      'Posts/Nested/c.md',
    ]);
    expect(selected[0].frontmatter.date).toBe('2026-12-24');
  });

  it('supports multiple folders and date option or Date today', () => {
    const files = [
      { path: 'a/one.md', frontmatter: { date: new Date(2026, 11, 24, 12, 0) } },
      { path: 'b/two.md', frontmatter: { date: '2026-12-24T08:00:00' } },
      { path: 'c/three.md', frontmatter: { date: '2026-12-24' } },
    ];
    const selected = selectScheduledArticles({
      files,
      folderPaths: ['a', 'b'],
      date: new Date(2026, 11, 24, 9, 0),
    });
    expect(selected.map((item) => item.path)).toEqual(['a/one.md', 'b/two.md']);
  });

  it('returns empty list for invalid target date and reads frontmatter via adapter', () => {
    const files = [{ path: 'posts/a.md', frontmatter: { date: '2026-12-24' } }];
    expect(selectScheduledArticles({ files, folderPaths: ['posts'], date: 'bad-date' })).toEqual([]);

    const selected = selectScheduledArticles({
      files: [{ path: 'posts/a.md' }],
      folderPaths: ['posts'],
      today: '2026-12-24',
      getFrontmatter: (file) => ({ date: file.path.endsWith('a.md') ? '2026-12-24' : '' }),
    });
    expect(selected).toHaveLength(1);
  });

  it('adapts metadataCache into article metadata list', () => {
    const cache = new Map([
      ['posts/a.md', { frontmatter: { date: '2026-12-24' } }],
      ['posts/b.md', { frontmatter: { date: '2026-12-25' } }],
    ]);
    const metadataCache = {
      getMarkdownFiles: () => [{ path: 'posts/a.md' }, { path: 'posts/b.md' }],
      getFileCache: (file) => cache.get(file.path) || null,
    };
    const selected = selectScheduledArticles({
      files: articlesFromMetadataCache(metadataCache),
      folderPaths: ['posts'],
      today: '2026-12-24',
    });
    expect(selected.map((item) => item.path)).toEqual(['posts/a.md']);
  });
});
