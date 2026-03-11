import { Router, Request, Response } from 'express';
import prisma from '../utils/prisma';
import { getCache, setCache } from '../utils/cache';

const router = Router();

// GET /posts/published: List all published posts
router.get('/published', async (req: Request, res: Response) => {
    try {
        const page = Math.max(1, parseInt(req.query.page as string) || 1);
        const limit = Math.max(1, parseInt(req.query.limit as string) || 10);
        const skip = (page - 1) * limit;

        const cacheKey = `posts:published:page:${page}:limit:${limit}`;
        const cachedData = await getCache(cacheKey);

        if (cachedData) {
            res.status(200).json(cachedData);
            return;
        }

        const [posts, total] = await Promise.all([
            prisma.post.findMany({
                where: { status: 'published' },
                skip,
                take: limit,
                orderBy: { published_at: 'desc' },
                include: { author: { select: { username: true } } }
            }),
            prisma.post.count({ where: { status: 'published' } })
        ]);

        const result = { data: posts, page, limit, total };
        await setCache(cacheKey, result, 3600);

        res.status(200).json(result);
    } catch (err) {
        res.status(500).json({ error: 'Internal server error' });
    }
});

// GET /posts/published/:id: Retrieve a specific published post
router.get('/published/:id', async (req: Request, res: Response) => {
    try {
        const postId = parseInt(req.params.id as string);
        const cacheKey = `post:${postId}`;
        const cachedData = await getCache(cacheKey);

        if (cachedData && cachedData.status === 'published') {
            res.status(200).json(cachedData);
            return;
        }

        const post = await prisma.post.findFirst({
            where: { id: postId, status: 'published' },
            include: { author: { select: { username: true } } }
        });

        if (!post) {
            res.status(404).json({ error: 'Post not found or not published' });
            return;
        }

        await setCache(cacheKey, post, 3600);
        res.status(200).json(post);
    } catch (err) {
        res.status(500).json({ error: 'Internal server error' });
    }
});

// GET /search?q={query}: Full-text search on title and content of published posts
router.get('/search', async (req: Request, res: Response) => {
    try {
        const query = req.query.q as string;
        if (!query) {
            res.status(400).json({ error: 'Query parameter q is required' });
            return;
        }

        // Prisma uses `contains` for ILIKE searching in Postgres
        // For full-text search, we can use `search` if Preview Features are enabled, 
        // but ILIKE works well for basic. We'll use a combination of title and content search.
        const posts = await prisma.post.findMany({
            where: {
                status: 'published',
                OR: [
                    { title: { contains: query, mode: 'insensitive' } },
                    { content: { contains: query, mode: 'insensitive' } }
                ]
            },
            include: { author: { select: { username: true } } },
            take: 50 // limit search results
        });

        res.status(200).json(posts);
    } catch (err) {
        res.status(500).json({ error: 'Internal server error' });
    }
});

export default router;
