// src/config.ts
var QQError = class extends Error {
  code;
  notSent;
  constructor(code, message, notSent = false) {
    super(message);
    this.code = code;
    this.notSent = notSent;
  }
};
function object(value) {
  return value && typeof value === "object" && !Array.isArray(value) ? value : {};
}
function id(value) {
  if (typeof value === "number" && Number.isSafeInteger(value)) return String(value);
  if (typeof value === "string" && /^-?\d{1,20}$/.test(value)) return BigInt(value).toString();
  throw new QQError("invalid_id", "\u6D88\u606F\u6216\u8D26\u53F7\u6807\u8BC6\u65E0\u6548\u3002");
}
function account(value) {
  const result = id(value);
  if (!/^[1-9]\d{4,19}$/.test(result)) throw new QQError("invalid_account", "QQ \u53F7\u683C\u5F0F\u65E0\u6548\u3002");
  return result;
}
var segmentationDefaults = {
  enabled: false,
  onlyLLMResult: true,
  maxLength: 150,
  regex: ".*?[\u3002\uFF1F\uFF01~\u2026]+|.+$",
  cleanupRegex: "",
  intervalMethod: "random",
  interval: "1.5,3.5",
  logBase: 2.6
};
var legacyMediaHosts = ["qq.com", "qpic.cn", "gtimg.cn", "gtimg.com"];
var defaults = {
  schemaVersion: 3,
  enabled: false,
  connectionMode: "desktop",
  qqPath: "",
  wsUrl: "",
  accessToken: "",
  accountId: "",
  allowedUsers: [],
  permission: "off",
  visionModelId: "",
  speechMode: "platform",
  sttModelId: "",
  requestTimeoutMs: 3e4,
  reconnectMaxMs: 3e4,
  minReplyIntervalMs: 1500,
  maxMessageChars: 16e3,
  maxMediaBytes: 20 * 1024 * 1024,
  maxMediaItems: 8,
  mediaHosts: [...legacyMediaHosts, "multimedia.nt.qq.com.cn"],
  segmentedReply: segmentationDefaults,
  galleryEnabled: true,
  videoShareFormat: "card",
  mergeIncoming: true
};

// src/gallery-send.ts
function gallerySendingTools(ctx, qq, gallery, lifetime = ctx.signal) {
  if (qq.outboundMediaApiVersion !== "1.0.0") throw Error("QQ \u56FE\u5E93\u53D1\u9001\u9700\u8981\u517C\u5BB9\u7684\u56FE\u6587\u53D1\u9001\u63A5\u53E3\u3002");
  const key = (args, session) => {
    if (typeof session.id !== "string" || !session.id) throw new QQError("session", "\u7F3A\u5C11\u53EF\u4FE1\u4F1A\u8BDD\u3002");
    if (typeof args.actionId !== "string" || !args.actionId.trim() || args.actionId.length > 128 || /[\u0000-\u001f\u007f]/.test(args.actionId))
      throw new QQError("input", "\u9700\u8981\u7A33\u5B9A\u52A8\u4F5C ID\u3002");
    return { sessionId: session.id, userId: account(args.userId), actionId: args.actionId };
  };
  const failed = (session) => ({
    status: session.signal?.aborted || lifetime.aborted || ctx.signal.aborted ? "cancelled" : "blocked",
    confirmed: false,
    error: "\u56FE\u7247\u4E0D\u53EF\u8BFB\u53D6\u6216\u53D1\u9001\u88AB\u62D2\u7EDD\u3002\u8BF7\u6838\u5BF9\u56FE\u5E93\u8D44\u6E90\u3001\u767D\u540D\u5355\u3001\u6743\u9650\u53CA\u53D1\u9001\u56DE\u6267\uFF1B\u4E0D\u8981\u6362\u52A8\u4F5C ID \u76F2\u76EE\u91CD\u8BD5\u3002",
    retryAutomatically: false
  });
  const common = {
    userId: { type: "string", description: "\u5148\u901A\u8FC7 qq_list_recipients \u6838\u5B9E\u7684 QQ \u597D\u53CB\u3002" },
    actionId: { type: "string", minLength: 1, maxLength: 128, description: "\u672C\u6B21\u56FE\u6587\u52A8\u4F5C\u7684\u7A33\u5B9A ID\uFF1B\u67E5\u8BE2\u548C\u660E\u786E\u91CD\u8BD5\u4FDD\u6301\u6B64 ID\uFF0C\u4E0D\u6362 ID \u91CD\u53D1\u3002" }
  };
  return [{
    name: "qq_send_gallery",
    danger: "ask",
    origin: { platform: "QQ \u79C1\u804A", action: "\u53D1\u9001\u56FE\u5E93\u56FE\u6587" },
    description: "\u5C06\u56FE\u5E93\u56FE\u7247/\u8868\u60C5\u548C\u53EF\u9009\u6587\u5B57\u6309 parts \u987A\u5E8F\u53D1\u7ED9\u5DF2\u6388\u6743 QQ \u597D\u53CB\uFF0C\u7B49\u5F85\u9010\u9879\u5E73\u53F0\u6D88\u606F ID\u3002\u56FE\u7247 ID \u5148\u7531 gallery_search/gallery_list \u5F97\u5230\uFF1B\u4E0D\u53EF\u4F20 URL\u3001\u8DEF\u5F84\u3001base64 \u6216\u4F1A\u8BDD ID\u3002\u652F\u6301\u7EAF\u56FE\u7247\u8BA1\u5212\u3001\u591A\u56FE\u53CA\u56FE\u524D/\u56FE\u95F4/\u56FE\u540E\u6587\u5B57\uFF1B\u6587\u5B57\u6CBF\u7528 QQ \u5206\u6BB5\u8BBE\u7F6E\u3002\u53EA\u80FD\u6267\u884C\u5DF2\u6388\u6743\u6216\u7EA6\u5B9A\u7684\u53D1\u9001\u3002\u76F8\u540C\u52A8\u4F5C\u91CD\u590D\u8C03\u7528\u4FDD\u6301\u76F8\u540C actionId \u548C parts\uFF1B\u7ED3\u679C\u4E0D\u786E\u5B9A\u5148\u67E5\u56DE\u6267\uFF0C\u7981\u6B62\u6362 ID \u91CD\u53D1\u3002retry=true \u4EC5\u5728\u7528\u6237\u660E\u786E\u8981\u6C42\u4E14 canRetry=true \u65F6\u4F7F\u7528\uFF0C\u53EA\u7EE7\u7EED\u672A\u786E\u8BA4\u9879\u76EE\u3002\u666E\u901A\u804A\u5929\u8C03\u7528\u540E\u4ECD\u987B\u7ED9\u51FA\u6700\u7EC8\u6587\u5B57\uFF0C\u4E0D\u91CD\u590D\u5DF2\u7ECF\u53D1\u51FA\u7684\u56FE\u6587\uFF0C\u4E5F\u4E0D\u8981\u628A\u5931\u8D25\u8BF4\u6210\u53D1\u9001\u6210\u529F\u3002",
    schema: { type: "object", properties: {
      ...common,
      retry: { type: "boolean", description: "\u9ED8\u8BA4 false\uFF1B\u4EC5\u7528\u6237\u660E\u786E\u8981\u6C42\u7EE7\u7EED\u5DF2\u77E5\u5931\u8D25/\u53D6\u6D88\u7684\u540C\u4E00\u8BA1\u5212\u65F6\u8BBE\u4E3A true\u3002" },
      parts: { type: "array", minItems: 1, maxItems: 16, items: { type: "object", properties: {
        type: { type: "string", enum: ["text", "image"] },
        text: { type: "string", maxLength: 32e3 },
        id: { type: "string", description: "\u56FE\u5E93\u56FE\u7247 ID\uFF0C\u4EC5 image \u9879\u586B\u5199\u3002" },
        mode: { type: "string", enum: ["auto", "image", "meme"], description: "\u9ED8\u8BA4 auto\uFF0C\u6309\u56FE\u5E93\u7528\u9014\u9009\u62E9\uFF1B\u672A\u6807\u4E3A meme \u7684\u56FE\u7247\u4E0D\u80FD\u5F3A\u884C\u4F5C\u4E3A\u8868\u60C5\u53D1\u9001\u3002" }
      }, required: ["type"], additionalProperties: false } }
    }, required: ["userId", "actionId", "parts"], additionalProperties: false },
    async run(args, session) {
      try {
        if (session.transientContext) throw new QQError("transient", "\u672C\u8F6E\u542B\u4E34\u65F6\u5916\u90E8\u8D44\u6599\uFF0C\u4E0D\u80FD\u5C06\u539F\u6587\u5B58\u5165\u56FE\u6587\u53D1\u9001\u8BA1\u5212\u3002");
        const input = object(args), target = key(input, session);
        if (session.permission !== "full" || Object.keys(input).some((k) => !["userId", "actionId", "parts", "retry"].includes(k)) || input.retry !== void 0 && typeof input.retry !== "boolean" || !Array.isArray(input.parts) || !input.parts.length || input.parts.length > 16)
          throw new QQError("input", "\u6743\u9650\u6216\u56FE\u6587\u53C2\u6570\u65E0\u6548\u3002");
        const signal = AbortSignal.any([ctx.signal, lifetime, ...session.signal ? [session.signal] : []]);
        const parts = [];
        let imageCount = 0, encodedSize = 0;
        for (const raw of input.parts) {
          signal.throwIfAborted();
          const p = { ...object(raw) };
          // Some providers populate unused fields in the shared part schema.
          if (p.type === "image" && p.text === "") delete p.text;
          if (p.type === "text") {
            if (p.mode === "auto") delete p.mode;
            if (p.id === "") delete p.id;
          }
          if (p.type === "text" && Object.keys(p).every((k) => ["type", "text"].includes(k)) && typeof p.text === "string" && p.text.trim()) {
            parts.push({ type: "text", text: p.text });
            continue;
          }
          if (p.type !== "image" || Object.keys(p).some((k) => !["type", "id", "mode"].includes(k)) || typeof p.id !== "string" || !/^[a-f0-9]{64}$/.test(p.id) || !["auto", "image", "meme"].includes(String(p.mode ?? "auto")) || ++imageCount > 8)
            return { ...failed(session), error: "图文分段参数无效，未发送。文字项仅填 type 和 text，图片项仅填 type、64 位图库 id 和可选 mode，最多 8 张。不要自动重试。" };
          const description = await gallery.describe(p.id);
          if (description.archived || p.mode === "meme" && !description.purposes.includes("meme")) throw new QQError("image", "\u56FE\u7247\u5DF2\u5F52\u6863\u6216\u4E0D\u5141\u8BB8\u4F5C\u4E3A\u8868\u60C5\u53D1\u9001\u3002");
          const media = await gallery.readMedia(p.id, { signal });
          signal.throwIfAborted();
          encodedSize += media.base64.length;
          if (encodedSize > Math.ceil(25 * 1024 * 1024 / 3) * 4) throw new QQError("size", "\u5355\u6B21\u56FE\u6587\u539F\u56FE\u603B\u91CF\u8D85\u8FC7 25 MiB\u3002");
          parts.push({ type: "image", ...media, asMeme: p.mode === "meme" || p.mode !== "image" && description.purposes.includes("meme") });
        }
        if (!imageCount) throw new QQError("input", "\u81F3\u5C11\u9700\u8981\u4E00\u5F20\u56FE\u5E93\u56FE\u7247\u3002");
        return await qq.sendMedia({ ...target, personaId: session.personaId, parts }, { signal, retry: input.retry === true });
      } catch {
        return failed(session);
      }
    }
  }, {
    name: "qq_gallery_delivery",
    danger: "safe",
    origin: { platform: "QQ \u79C1\u804A", action: "\u67E5\u8BE2\u56FE\u6587\u53D1\u9001\u56DE\u6267" },
    description: "\u67E5\u8BE2\u672C\u4F1A\u8BDD\u5185\u67D0\u6B21 QQ \u56FE\u6587\u52A8\u4F5C\u7684\u9010\u9879\u53D1\u9001\u56DE\u6267\uFF1B\u4E0D\u53D1\u6D88\u606F\u3001\u4E0D\u8BFB\u53D6\u539F\u56FE\u3001\u4E0D\u91CD\u8BD5\u3002\u53EA\u6709 sent \u4E14 confirmed=true \u8868\u793A\u5168\u90E8\u6709\u771F\u5B9E\u5E73\u53F0\u6D88\u606F ID\u3002uncertain \u4E0D\u5141\u8BB8\u81EA\u52A8\u6216\u624B\u52A8\u76F2\u91CD\u53D1\uFF1B\u90E8\u5206 sent \u9879\u4E5F\u4E0D\u80FD\u91CD\u590D\u53D1\u9001\u3002",
    schema: { type: "object", properties: common, required: ["userId", "actionId"], additionalProperties: false },
    async run(args, session) {
      try {
        lifetime.throwIfAborted();
        const input = object(args);
        if (Object.keys(input).some((k) => !["userId", "actionId"].includes(k))) throw new QQError("input", "\u67E5\u8BE2\u53C2\u6570\u65E0\u6548\u3002");
        return await qq.mediaDelivery(key(input, session));
      } catch {
        return failed(session);
      }
    }
  }];
}
function registerGallerySending(ctx) {
  for (const tool of gallerySendingTools(ctx, ctx.get("qq"), ctx.get("gallery")))
    ctx.tools.register(tool);
}

// src/gallery-bridge.ts
function galleryReceiver(gallery, lifetime) {
  return async (image, { signal }) => {
    try {
      const combined = AbortSignal.any([lifetime, signal]);
      combined.throwIfAborted();
      if (!["image/png", "image/jpeg", "image/webp", "image/gif"].includes(image.mime)) return null;
      const result = await gallery.offerMedia({ sessionId: image.sessionId, base64: image.base64, source: "qq" }, { signal: combined });
      combined.throwIfAborted();
      return result;
    } catch {
      return null;
    }
  };
}
async function apply(ctx) {
  if (typeof ctx.optional === "function") return;
  const qq = ctx.get("qq");
  const gallery = ctx.get("gallery");
  if (qq.mediaApiVersion !== "1.0.0" || typeof qq.registerMediaReceiver !== "function")
    throw Error("QQ \u56FE\u5E93\u63A5\u5165\u9700\u8981 QQ 0.8.0 \u6216\u517C\u5BB9\u5A92\u4F53\u63A5\u53E3\u3002");
  let unregister;
  ctx.effect(() => async () => {
    await unregister?.();
  });
  unregister = await qq.registerMediaReceiver(galleryReceiver(gallery, ctx.signal), { signal: ctx.signal });
  registerGallerySending(ctx);
}
export {
  apply,
  galleryReceiver
};
/*! Copyright (c) 2026 iinukami and contributors.
 * SPDX-License-Identifier: AGPL-3.0-only
 * Additional terms under AGPLv3 Section 7: see LICENSE-ADDITIONAL.
 */
