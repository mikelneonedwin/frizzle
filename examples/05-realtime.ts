import type { Firestore } from "firebase/firestore";
import { init, schema } from "../index";

declare const db: Firestore;

const frizzle = init(db);

const comments = frizzle.table("comments", {
  postId: schema.string(),
  author: schema.string(),
  body: schema.string(),
  likes: schema.number().int(),
});

const stopDocument = comments.subscribe("comment-1", (comment) => {
  if (!comment) {
    console.log("Comment deleted");
    return;
  }

  console.log(comment.data.body);
});

const stopQuery = comments.subscribeAll(
  (docs) => {
    console.log("Loaded comments:", docs.length);
  },
  {
    where: [{ field: "postId", op: "==", value: "post-1" }],
    orderBy: [{ field: "likes", direction: "desc" }],
    limit: 20,
  },
  {
    includeMetadataChanges: true,
  },
);

frizzle.onSnapshotsInSync(() => {
  console.log("All active listeners are in sync");
});

stopDocument();
stopQuery();
