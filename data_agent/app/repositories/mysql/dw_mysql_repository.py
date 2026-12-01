from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession


class DWMysqlRepository:
    """
    操作dw数据库持久层
    """
    def __init__(self,session:AsyncSession):
        self.session = session

    async def get_column_values(self, table_id, name, limit=20):
        """
        获取字段信息并取值
        :param table_id:表id
        :param name:字段名
        :param limit:取多少条
        :return:返回
        """
        #生成sql
        sql = text(f"select {name} from {table_id} limit {limit};")
        #执行sql
        result = await self.session.execute(sql)
        #返回每一行的列表值
        return result.scalars().all()

    async def get_column_types(self, table_name):
        """
        查询字段类型
        :param name:表名
        :return:字典{字段名：字段类型}
        """

        #生成sql
        sql = text(f"show columns from {table_name}; ")
        #执行sql
        result = await self.session.execute(sql)
        #返回结果
        return {row.Field: row.Type for row in result.all()}

    async def get_db_info(self):
        """
        查询数据库环境信息，版本、方言
        :return:
        """
        # 查询数据版本
        result = await self.session.execute(text("select version()"))
        # 解析结果
        version = result.scalar()

        # 查询数据方言
        dialect = self.session.get_bind().dialect.name
        return {"version": version, "dialect": dialect}

    async def validate_sql(self, sql: str):
        """
        使用explain 关键字校验sql
        """
        await  self.session.execute(text(f"explain {sql}"))

    async def execute_sql(self, sql):
        """
        执行最终的sql语句，获取结果
        :param sql:
        :return:
        """
        result = await self.session.execute(text(sql))
        return [dict(row) for row in result.mappings().all()]
