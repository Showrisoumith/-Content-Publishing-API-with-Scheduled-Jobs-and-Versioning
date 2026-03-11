import { Worker, Job } from 'bullmq';
import { redisConnection, publishQueue } from './utils/queue';
import prisma from './utils/prisma';
import { deleteCache } from './utils/cache';

const publishWorker = new Worker(
    'publish-posts',
    async (job: Job) => {
        console.log(`[Worker] Running scheduled publishing job ${job.id}`);

        const now = new Date();

        // Find scheduled posts conceptually due for publishing
        const postsToPublish = await prisma.post.findMany({
            where: {
                status: 'scheduled',
                scheduled_for: { lte: now }
            }
        });

        if (postsToPublish.length === 0) {
            console.log('[Worker] No posts to publish.');
            return;
        }

        // Process each transactionally and idempotently
        for (const post of postsToPublish) {
            try {
                await prisma.$transaction(async (tx) => {
                    // Double-check status inside the transaction for idempotency
                    const currentPost = await tx.post.findUnique({ where: { id: post.id } });
                    if (currentPost && currentPost.status === 'scheduled') {
                        await tx.post.update({
                            where: { id: post.id },
                            data: {
                                status: 'published',
                                published_at: now
                            }
                        });
                        console.log(`[Worker] Published post ${post.id}`);
                        await deleteCache(`post:${post.id}`);
                        await deleteCache('posts:*');
                    }
                });
            } catch (err) {
                console.error(`[Worker] Failed to publish post ${post.id}`, err);
            }
        }
    },
    { connection: redisConnection as any }
);

publishWorker.on('completed', job => {
    console.log(`[Worker] Job ${job.id} completed successfully`);
});

publishWorker.on('failed', (job, err) => {
    console.error(`[Worker] Job ${job?.id} failed with error ${err.message}`);
});

console.log('[Worker] Worker started listening to queue publish-posts');
