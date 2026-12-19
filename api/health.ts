import { campusHealth } from '../src/server/campusApi';

export default function handler(_req: unknown, res: { status: (code: number) => { json: (body: unknown) => void } }) {
  res.status(200).json(campusHealth());
}
