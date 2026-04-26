/* eslint-disable @typescript-eslint/no-explicit-any */
import { writeToString } from "fast-csv";

export default async (row: any[] | any[]) => {
  return await writeToString(row, { headers: true });
};
