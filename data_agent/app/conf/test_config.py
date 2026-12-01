from pathlib import Path
import yaml
from omegaconf import OmegaConf
from pydantic.dataclasses import dataclass

# 定义数据模型
@dataclass
class Person:
    name: str
    age: int
    height: float

# 得到yaml配置文件的绝对路径
yaml_path = Path(__file__).parents[2] / "conf/test_config.yaml"

# 根据路径加载配置文件数据 =》DictConfig对象
yaml_data = OmegaConf.load(yaml_path)

# 将数据转换为Person类型的对象
# OmegaConf.to_object(_yaml_data)   # 不可以，生成的是字典
person: Person = OmegaConf.to_object(OmegaConf.merge(Person, yaml_data))

# 输出
print(person, type(person))
print(person.name)