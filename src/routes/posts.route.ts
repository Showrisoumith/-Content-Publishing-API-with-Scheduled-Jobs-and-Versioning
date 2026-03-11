import { Router, Request, Response } from 'express';
import { authenticateToken, requireAuthor } from '../middlewares/auth.middleware';
import prisma from '../utils/prisma';
import { generateSlug } from '../utils/helpers';
import { deleteCache } from '../utils/cache';
import { Prisma } from '@prisma/client';

const router = Router();
router.use(authenticateToken, requireAuthor);

// POST /posts: Create a new post
router.post('/', async (req: Request, res: Response) => {
    try {
        const { title, content } = req.body;
        let baseSlug = generateSlug(title);
        let slug = baseSlug;

        // Ensure slug is unique
        let counter = 1;
        while (await prisma.post.findUnique({ where: { slug } })) {
            slug = `${baseSlug}-${counter}`;
            counter++;
        }

        const post = await prisma.post.create({
            data: {
                title,
                slug,
                content,
                status: 'draft',
                author_id: req.user!.id,
            }
        });

        res.status(201).json(post);
    } catch (err) {
        res.status(500).json({ error: 'Internal server error' });
    }
});

// GET /posts: List all posts by the authenticated author. Support pagination.
router.get('/', async (req: Request, res: Response) => {
    try {
        const page = Math.max(1, parseInt(req.query.page as string) || 1);
        const limit = Math.max(1, parseInt(req.query.limit as string) || 10);
        const skip = (page - 1) * limit;

        const [posts, total] = await Promise.all([
            prisma.post.findMany({
                where: { author_id: req.user!.id },
                skip,
                take: limit,
                orderBy: { created_at: 'desc' }
            }),
            prisma.post.count({ where: { author_id: req.user!.id } })
        ]);

        res.status(200).json({ data: posts, page, limit, total });
    } catch (err) {
        res.status(500).json({ error: 'Internal server error' });
    }
});

// GET /posts/:id: Retrieve a specific post by ID.
router.get('/:id', async (req: Request, res: Response) => {
    try {
        const post = await prisma.post.findFirst({
            where: { id: parseInt(req.params.id as string), author_id: req.user!.id }
        });
        if (!post) {
            res.status(404).json({ error: 'Post not found' });
            return;
        }
        res.status(200).json(post);
    } catch (err) {
        res.status(500).json({ error: 'Internal server error' });
    }
});

// PUT /posts/:id: Update a post. Must trigger content versioning.
router.put('/:id', async (req: Request, res: Response) => {
    try {
        const postId = parseInt(req.params.id as string);
        const { title, content } = req.body;

        const existingPost = await prisma.post.findFirst({ where: { id: postId, author_id: req.user!.id } });
        if (!existingPost) {
            res.status(404).json({ error: 'Post not found' });
            return;
        }

        let slug = existingPost.slug;
        if (title && title !== existingPost.title) {
            let baseSlug = generateSlug(title);
            slug = baseSlug;
            let counter = 1;
            while (await prisma.post.findFirst({ where: { slug, id: { not: postId } } })) {
                slug = `${baseSlug}-${counter}`;
                counter++;
            }
        }

        // Use transaction to update post and create revision
        const [updatedPost] = await prisma.$transaction([
            prisma.post.update({
                where: { id: postId },
                data: { title, slug, content }
            }),
            prisma.postRevision.create({
                data: {
                    post_id: postId,
                    title_snapshot: existingPost.title,
                    content_snapshot: existingPost.content,
                    revision_author_id: req.user!.id
                }
            })
        ]);

        // Invalidate cache
        await deleteCache(`post:${postId}`);
        await deleteCache('posts:*');

        res.status(200).json(updatedPost);
    } catch (err) {
        res.status(500).json({ error: 'Internal server error' });
    }
});

// DELETE /posts/:id
router.delete('/:id', async (req: Request, res: Response) => {
    try {
        const postId = parseInt(req.params.id as string);
        const existingPost = await prisma.post.findFirst({ where: { id: postId, author_id: req.user!.id } });
        if (!existingPost) {
            res.status(404).json({ error: 'Post not found' });
            return;
        }

        await prisma.post.delete({ where: { id: postId } });
        await deleteCache(`post:${postId}`);
        await deleteCache('posts:*');

        res.status(204).send();
    } catch (err) {
        res.status(500).json({ error: 'Internal server error' });
    }
});

// POST /posts/:id/publish
router.post('/:id/publish', async (req: Request, res: Response) => {
    try {
        const postId = parseInt(req.params.id as string);
        const existingPost = await prisma.post.findFirst({ where: { id: postId, author_id: req.user!.id } });
        if (!existingPost) {
            res.status(404).json({ error: 'Post not found' });
            return;
        }

        const updatedPost = await prisma.post.update({
            where: { id: postId },
            data: { status: 'published', published_at: new Date() }
        });

        await deleteCache(`post:${postId}`);
        await deleteCache('posts:*');

        res.status(200).json(updatedPost);
    } catch (err) {
        res.status(500).json({ error: 'Internal server error' });
    }
});

// POST /posts/:id/schedule
router.post('/:id/schedule', async (req: Request, res: Response) => {
    try {
        const postId = parseInt(req.params.id as string);
        const { scheduled_for } = req.body;

        if (!scheduled_for || new Date(scheduled_for).getTime() <= Date.now()) {
            res.status(400).json({ error: 'scheduled_for must be a valid future datetime' });
            return;
        }

        const existingPost = await prisma.post.findFirst({ where: { id: postId, author_id: req.user!.id } });
        if (!existingPost) {
            res.status(404).json({ error: 'Post not found' });
            return;
        }

        const updatedPost = await prisma.post.update({
            where: { id: postId },
            data: { status: 'scheduled', scheduled_for: new Date(scheduled_for) }
        });

        res.status(200).json(updatedPost);
    } catch (err) {
        res.status(500).json({ error: 'Internal server error' });
    }
});

// GET /posts/:id/revisions
router.get('/:id/revisions', async (req: Request, res: Response) => {
    try {
        const postId = parseInt(req.params.id as string);
        const existingPost = await prisma.post.findFirst({ where: { id: postId, author_id: req.user!.id } });
        if (!existingPost) {
            res.status(404).json({ error: 'Post not found or unauthorized' });
            return;
        }

        const revisions = await prisma.postRevision.findMany({
            where: { post_id: postId },
            orderBy: { revision_timestamp: 'desc' },
            include: {
                revision_author: { select: { username: true } }
            }
        });

        res.status(200).json(
            revisions.map(r => ({
                revision_id: r.id,
                post_id: r.post_id,
                title_snapshot: r.title_snapshot,
                content_snapshot: r.content_snapshot,
                revision_author: r.revision_author.username,
                revision_timestamp: r.revision_timestamp
            }))
        );
    } catch (err) {
        res.status(500).json({ error: 'Internal server error' });
    }
});

export default router;
