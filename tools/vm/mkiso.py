# 답안 파일 하나를 담은 작은 ISO 를 만듦 (Windows 설치가 CD 의 autounattend.xml 을 찾아 읽음).
# 사용: python mkiso.py <autounattend.xml 틀> <암호 파일> <만들 iso>   (pycdlib 필요)
import io, sys
import pycdlib

xml = open(sys.argv[1], encoding='utf-8').read().replace('__PASSWORD__', open(sys.argv[2]).read().strip()).encode('utf-8')
iso = pycdlib.PyCdlib()
iso.new(joliet=3, vol_ident='UNATTEND')
iso.add_fp(io.BytesIO(xml), len(xml), '/AUTOUNAT.XML;1', joliet_path='/autounattend.xml')
iso.write(sys.argv[3])
iso.close()
print('wrote', sys.argv[3])
