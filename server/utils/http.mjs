/**
 * 路由层通用 HTTP 响应与参数解析工具。
 * 业务接口约定：成功 HTTP 200 + success:true，业务失败默认 HTTP 200 + success:false。
 */

/** 业务错误统一格式（JSON 接口默认 HTTP 200 + success:false） */
export function fail(res, errorMessage, errorCode = '400', httpStatus = 200) {
  res.status(httpStatus).send({
    success: false,
    data: null,
    errorCode,
    errorMessage,
  });
}

/** 构造可识别的业务错误对象，供路由内 try/catch 与中间件抛出 */
export function bizError(errorMessage, errorCode = '400', httpStatus = 200) {
  const error = new Error(errorMessage);
  error.isBiz = true;
  error.errorCode = errorCode;
  error.httpStatus = httpStatus;
  return error;
}

/** 解析正整数 ID，非法返回 null */
export function parseId(value) {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
}
