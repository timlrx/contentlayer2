import fs from 'node:fs'
import path from 'node:path'

import type * as core from '@contentlayer2/core'
import { E } from '@contentlayer2/utils/effect'
import { fileURLToPath } from 'url'
import { describe, expect, test } from 'vitest'

// Given we're running the tests of the ./dist directory, we need to point the `__dirname` back to the `src` directory
const testFileDir = path.dirname(fileURLToPath(import.meta.url)).replace('dist', 'src')

import { defineDocumentType } from '../../schema/defs/index.js'
import { runTest } from './utils.js'

describe('3-small-files', () => {
  const contentDirPath = path.join(testFileDir, 'fixtures', '3-small-files')

  test('a.md: hello world should work', async () => {
    const TestPost = defineDocumentType(() => ({
      name: 'TestPost',
      filePathPattern: `**/*.md`,
      fields: {},
    }))

    const { result } = await runTest({ documentTypes: [TestPost], contentDirPath, relativeFilePath: 'a.md' })

    expect(result._tag).toBe('Right')
    if (E.isRight(result)) {
      expect(result.right.document).toBeTruthy()
    }
  })

  test('a.md: file extension - contentType mismatch', async () => {
    const TestPost = defineDocumentType(() => ({
      name: 'TestPost',
      filePathPattern: `**/*.md`,
      contentType: 'data',
      fields: {},
    }))

    const { result } = await runTest({ documentTypes: [TestPost], contentDirPath, relativeFilePath: 'a.md' })

    expect(result._tag).toBe('Left')
    if (E.isLeft(result)) {
      expect(result.left._tag).toBe('FileExtensionMismatch')
    }
  })

  test('b.md: missing required field: list of strings', async () => {
    const TestPost = defineDocumentType(() => ({
      name: 'TestPost',
      filePathPattern: `**/*.md`,
      fields: {
        tags: { type: 'list', of: { type: 'string' }, required: true },
      },
    }))

    const { result } = await runTest({ documentTypes: [TestPost], contentDirPath, relativeFilePath: 'b.md' })

    expect(result._tag, 'Left')
    if (E.isLeft(result)) {
      expect(result.left._tag).toBe('MissingRequiredFieldsError')
    }
  })

  test('b.md: missing optional field: list of strings', async () => {
    const TestPost = defineDocumentType(() => ({
      name: 'TestPost',
      filePathPattern: `**/*.md`,
      fields: {
        tags: { type: 'list', of: { type: 'string' }, required: false },
      },
    }))

    const { result } = await runTest({ documentTypes: [TestPost], contentDirPath, relativeFilePath: 'b.md' })

    expect(result._tag).toBe('Right')
    if (E.isRight(result)) {
      expect(result.right.document).toBeTruthy()
    }
  })

  test('c.md: invalid frontmatter', async () => {
    const TestPost = defineDocumentType(() => ({
      name: 'TestPost',
      filePathPattern: `**/*.md`,
      fields: {
        tags: { type: 'list', of: { type: 'string' }, required: true },
        categories: { type: 'list', of: { type: 'string' }, required: true },
        // other: { type: 'boolean', required: true },
      },
    }))

    const { result } = await runTest({ documentTypes: [TestPost], contentDirPath, relativeFilePath: 'c.md' })

    expect(result._tag, 'Left')
    if (E.isLeft(result)) {
      expect(result.left._tag).toBe('IncompatibleFieldDataError')
    }
  })
})

describe('3-small-files: cache', () => {
  const contentDirPath = path.join(testFileDir, 'fixtures', '3-small-files')

  const TestPost = defineDocumentType(() => ({
    name: 'TestPost',
    filePathPattern: `**/*.md`,
    fields: {},
  }))

  const makeCacheItem = async (relativeFilePath: string): Promise<core.DataCache.CacheItem> => {
    const { result } = await runTest({ documentTypes: [TestPost], contentDirPath, relativeFilePath })
    if (E.isLeft(result)) throw new Error(`Expected ${relativeFilePath} to parse: ${result.left._tag}`)
    return result.right
  }

  // Marks a cache item so a test can tell whether the result came from the cache or was re-parsed
  const markAsCached = (cacheItem: core.DataCache.CacheItem): core.DataCache.CacheItem => ({
    ...cacheItem,
    document: { ...cacheItem.document, fromCache: true },
  })

  test('documentHash depends on file contents, not mtime', async () => {
    const before = await makeCacheItem('a.md')

    // Simulate a fresh `git clone`: same contents, different mtime
    const filePath = path.join(contentDirPath, 'a.md')
    const oneHourLater = new Date(fs.statSync(filePath).mtimeMs + 60 * 60 * 1000)
    fs.utimesSync(filePath, oneHourLater, oneHourLater)

    const after = await makeCacheItem('a.md')
    const other = await makeCacheItem('b.md')

    expect(after.documentHash).toBe(before.documentHash)
    expect(other.documentHash).not.toBe(before.documentHash)
  })

  test('returns the previous cache item when the hash matches', async () => {
    const cacheItem = await makeCacheItem('a.md')
    const previousCache: core.DataCache.Cache = { cacheItemsMap: { 'a.md': markAsCached(cacheItem) } }

    const { result } = await runTest({
      documentTypes: [TestPost],
      contentDirPath,
      relativeFilePath: 'a.md',
      previousCache,
    })

    expect(result._tag).toBe('Right')
    if (E.isRight(result)) {
      expect(result.right.document.fromCache).toBe(true)
    }
  })

  test('re-parses the document when the hash differs', async () => {
    const staleCacheItem = { ...(await makeCacheItem('a.md')), documentHash: 'stale' }
    const previousCache: core.DataCache.Cache = { cacheItemsMap: { 'a.md': markAsCached(staleCacheItem) } }

    const { result } = await runTest({
      documentTypes: [TestPost],
      contentDirPath,
      relativeFilePath: 'a.md',
      previousCache,
    })

    expect(result._tag).toBe('Right')
    if (E.isRight(result)) {
      expect(result.right.document.fromCache).toBeUndefined()
      expect(result.right.documentHash).not.toBe('stale')
    }
  })
})

describe('misc-files: empty-markdown', () => {
  const contentDirPath = path.join(testFileDir, 'fixtures', 'misc-files', 'empty-markdown')

  test('empty file should work with no required fields', async () => {
    const TestPost = defineDocumentType(() => ({
      name: 'TestPost',
      filePathPattern: `**/*.md`,
      fields: {},
    }))

    const { result } = await runTest({ documentTypes: [TestPost], contentDirPath, relativeFilePath: 'empty.md' })

    expect(result._tag).toBe('Right')
    if (E.isRight(result)) {
      expect(result.right.document).toBeTruthy()
    }
  })

  test('empty file should fail with required fields', async () => {
    const TestPost = defineDocumentType(() => ({
      name: 'TestPost',
      filePathPattern: `**/*.md`,
      fields: {
        title: { type: 'string', required: true },
      },
    }))

    const { result } = await runTest({ documentTypes: [TestPost], contentDirPath, relativeFilePath: 'empty.md' })

    expect(result._tag).toBe('Left')
    if (E.isLeft(result)) {
      expect(result.left._tag).toBe('MissingRequiredFieldsError')
    }
  })
})

describe('misc-files: empty-mdx', () => {
  const contentDirPath = path.join(testFileDir, 'fixtures', 'misc-files', 'empty-mdx')

  test('empty file should work with no required fields', async () => {
    const TestPost = defineDocumentType(() => ({
      name: 'TestPost',
      filePathPattern: `**/*.mdx`,
      contentType: 'mdx',
      fields: {},
    }))

    const { result } = await runTest({ documentTypes: [TestPost], contentDirPath, relativeFilePath: 'empty.mdx' })

    expect(result._tag).toBe('Right')
    if (E.isRight(result)) {
      expect(result.right.document).toBeTruthy()
    }
  })

  test('empty file should fail with required fields', async () => {
    const TestPost = defineDocumentType(() => ({
      name: 'TestPost',
      filePathPattern: `**/*.mdx`,
      contentType: 'mdx',
      fields: {
        title: { type: 'string', required: true },
      },
    }))

    const { result } = await runTest({ documentTypes: [TestPost], contentDirPath, relativeFilePath: 'empty.mdx' })

    expect(result._tag).toBe('Left')
    if (E.isLeft(result)) {
      expect(result.left._tag).toBe('MissingRequiredFieldsError')
    }
  })
})

describe('misc-files: empty-json', () => {
  const contentDirPath = path.join(testFileDir, 'fixtures', 'misc-files', 'empty-json')

  test('empty file should fail with no required fields', async () => {
    const TestPost = defineDocumentType(() => ({
      name: 'TestPost',
      filePathPattern: `**/*.json`,
      contentType: 'data',
      fields: {},
    }))

    const { result } = await runTest({ documentTypes: [TestPost], contentDirPath, relativeFilePath: 'empty.json' })

    expect(result._tag).toBe('Left')
    if (E.isLeft(result)) {
      expect(result.left._tag).toBe('InvalidJsonFileError')
    }
  })

  test('empty file should fail with required fields', async () => {
    const TestPost = defineDocumentType(() => ({
      name: 'TestPost',
      filePathPattern: `**/*.json`,
      contentType: 'data',
      fields: {
        title: { type: 'string', required: true },
      },
    }))

    const { result } = await runTest({ documentTypes: [TestPost], contentDirPath, relativeFilePath: 'empty.json' })

    expect(result._tag).toBe('Left')
    if (E.isLeft(result)) {
      expect(result.left._tag).toBe('InvalidJsonFileError')
    }
  })
})

describe('misc-files: empty-yaml', () => {
  const contentDirPath = path.join(testFileDir, 'fixtures', 'misc-files', 'empty-yaml')

  test('empty file should work with no required fields', async () => {
    const TestPost = defineDocumentType(() => ({
      name: 'TestPost',
      filePathPattern: `**/*.yaml`,
      contentType: 'data',
      fields: {},
    }))

    const { result } = await runTest({ documentTypes: [TestPost], contentDirPath, relativeFilePath: 'empty.yaml' })

    expect(result._tag).toBe('Right')
    if (E.isRight(result)) {
      expect(result.right.document).toBeTruthy()
    }
  })

  test('empty file should fail with required fields', async () => {
    const TestPost = defineDocumentType(() => ({
      name: 'TestPost',
      filePathPattern: `**/*.yaml`,
      contentType: 'data',
      fields: {
        title: { type: 'string', required: true },
      },
    }))

    const { result } = await runTest({ documentTypes: [TestPost], contentDirPath, relativeFilePath: 'empty.yaml' })

    expect(result._tag).toBe('Left')
    if (E.isLeft(result)) {
      expect(result.left._tag).toBe('MissingRequiredFieldsError')
    }
  })
})
