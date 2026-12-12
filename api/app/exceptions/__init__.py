"""오류는 항상 같은 형식(code · message)으로 알린다."""
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse


class AppError(Exception):
    def __init__(self, status: int, code: str, message: str):
        self.status, self.code, self.message = status, code, message


def not_found(what: str = "대상") -> AppError:
    return AppError(404, "NOT_FOUND", f"{what}을(를) 찾을 수 없어요.")


def forbidden(message: str = "권한이 없어요.") -> AppError:
    return AppError(403, "FORBIDDEN", message)


def register(app: FastAPI) -> None:
    @app.exception_handler(AppError)
    async def _app_error(_: Request, exc: AppError):
        return JSONResponse(status_code=exc.status, content={"code": exc.code, "message": exc.message})

    @app.exception_handler(RequestValidationError)
    async def _validation(_: Request, exc: RequestValidationError):
        first = exc.errors()[0] if exc.errors() else {}
        field = ".".join(str(p) for p in first.get("loc", [])[1:])
        return JSONResponse(
            status_code=422,
            content={"code": "VALIDATION_ERROR", "message": f"{field}: {first.get('msg', '입력값 오류')}"},
        )
