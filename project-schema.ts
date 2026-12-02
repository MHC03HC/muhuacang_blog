import { z } from 'zod'
import { maxProjectSlugLength, projectDefaults, projectSlugPattern, projectStatuses } from './app/utils/projects.ts'

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
const text = (max: number) => z.string().min(1).max(max).regex(/\S/, '字段不能只有空白字符')

export const projectSchema = z.object({
  title: text(120),
  slug: z.string().max(maxProjectSlugLength).regex(projectSlugPattern),
  description: text(500),
  status: z.enum(projectStatuses).default(projectDefaults.status),
  featured: z.boolean().default(projectDefaults.featured),
  order: z.number().int().min(0).max(99999).default(projectDefaults.order),
  startDate: date.optional(),
  updated: date.optional(),
  technologies: z.array(text(48)).max(16).default([]),
  github: z.string().max(240).optional(),
  cover: z.string().max(240).optional()
})

const articleDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, '日期格式应为 YYYY-MM-DD')

export const postSchema = z.object({
  title: z.string().min(1),
  slug: z.string().min(1),
  description: z.string().min(1),
  excerpt: z.string().optional(),
  date: articleDate,
  updated: articleDate.optional(),
  category: z.string().default(''),
  author: z.string().default('阿木木'),
  tags: z.array(z.string()).default([])
})

export const wikiSchema = z.object({
  title: z.string().min(1),
  slug: z.string().default(''),
  topic: z.string().default(''),
  topicIndex: z.boolean().default(false),
  navId: z.string().default(''),
  navParent: z.string().default(''),
  description: z.string().default(''),
  category: z.string().default(''),
  updated: articleDate.or(z.literal('')).default(''),
  tags: z.array(z.string()).default([]),
  related: z.array(z.string()).default([])
})
