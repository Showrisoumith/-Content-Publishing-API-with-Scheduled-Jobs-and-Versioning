import express from 'express';
import cors from 'cors';
import authRoutes from './routes/auth.route';
import postRoutes from './routes/posts.route';
import mediaRoutes from './routes/media.route';
import publicRoutes from './routes/public.route';

const app = express();
app.use(cors());
app.use(express.json());

app.use('/auth', authRoutes);
app.use('/posts', postRoutes); // author routes
app.use('/media', mediaRoutes);
app.use('/', publicRoutes); // public routes (GET /posts/published, GET /search)

export default app;
