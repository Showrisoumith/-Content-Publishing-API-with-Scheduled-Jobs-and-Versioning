import Redis from 'ioredis';

const redis = new Redis({
    host: process.env.REDIS_HOST || 'localhost',
    port: parseInt(process.env.REDIS_PORT || '6379'),
});

export const getCache = async (key: string) => {
    const data = await redis.get(key);
    return data ? JSON.parse(data) : null;
};

export const setCache = async (key: string, value: any, ttlSeconds: number = 3600) => {
    await redis.set(key, JSON.stringify(value), 'EX', ttlSeconds);
};

export const deleteCache = async (keyPattern: string) => {
    const keys = await redis.keys(keyPattern);
    if (keys.length > 0) {
        await redis.del(...keys);
    }
};

export default redis;
